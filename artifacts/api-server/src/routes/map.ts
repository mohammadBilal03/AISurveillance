import { Router } from "express";
import { db } from "@workspace/db";
import { camerasTable } from "@workspace/db";
import { sql } from "drizzle-orm";
import {
  GetMapEntitiesQueryParams,
  GetMapTracksQueryParams,
} from "@workspace/api-zod";

const router = Router();

router.get("/map/entities", async (req, res) => {
  const query = GetMapEntitiesQueryParams.parse(req.query);

  const typeCond = query.type ? sql`AND e.type = ${query.type}` : sql``;
  const startCond = query.startTime
    ? sql`AND d.frame_timestamp >= ${new Date(query.startTime)}`
    : sql``;
  const endCond = query.endTime
    ? sql`AND d.frame_timestamp <= ${new Date(query.endTime)}`
    : sql``;

  const result = await db.execute<{
    entityId: number;
    type: string;
    label: string | null;
    latitude: number;
    longitude: number;
    lastSeenAt: Date;
    cameraId: number;
  }>(sql`
    SELECT DISTINCT ON (e.id)
      e.id as "entityId", e.type, e.label,
      d.latitude, d.longitude,
      d.frame_timestamp as "lastSeenAt",
      v.camera_id as "cameraId"
    FROM entities e
    JOIN detections d ON d.entity_id = e.id
    JOIN videos v ON d.video_id = v.id
    WHERE d.latitude IS NOT NULL AND d.longitude IS NOT NULL
      ${typeCond} ${startCond} ${endCond}
    ORDER BY e.id, d.frame_timestamp DESC
  `);

  res.json(
    result.rows.map((r) => ({
      entityId: r.entityId,
      type: r.type,
      label: r.label,
      latitude: Number(r.latitude),
      longitude: Number(r.longitude),
      lastSeenAt: new Date(r.lastSeenAt).toISOString(),
      cameraId: r.cameraId,
    }))
  );
});

router.get("/map/tracks", async (req, res) => {
  const query = GetMapTracksQueryParams.parse(req.query);

  const entityIds = query.entityIds
    ? query.entityIds.split(",").map(Number).filter(Boolean)
    : null;

  const entityCond =
    entityIds && entityIds.length > 0
      ? sql`AND e.id = ANY(ARRAY[${sql.raw(entityIds.join(","))}]::int[])`
      : sql``;
  const startCond = query.startTime
    ? sql`AND d.frame_timestamp >= ${new Date(query.startTime)}`
    : sql``;
  const endCond = query.endTime
    ? sql`AND d.frame_timestamp <= ${new Date(query.endTime)}`
    : sql``;

  const result = await db.execute<{
    entityId: number;
    type: string;
    label: string | null;
    timestamp: Date;
    latitude: number;
    longitude: number;
    cameraId: number;
    cameraName: string;
    confidence: number;
  }>(sql`
    SELECT e.id as "entityId", e.type, e.label,
           d.frame_timestamp as "timestamp",
           d.latitude, d.longitude,
           c.id as "cameraId", c.name as "cameraName",
           d.confidence
    FROM entities e
    JOIN detections d ON d.entity_id = e.id
    JOIN videos v ON d.video_id = v.id
    JOIN cameras c ON v.camera_id = c.id
    WHERE d.latitude IS NOT NULL AND d.longitude IS NOT NULL
      ${entityCond} ${startCond} ${endCond}
    ORDER BY e.id, d.frame_timestamp ASC
    LIMIT 5000
  `);

  // Group by entity
  const entityMap = new Map<
    number,
    { entityId: number; type: string; label: string | null; points: typeof result.rows }
  >();
  for (const row of result.rows) {
    if (!entityMap.has(row.entityId)) {
      entityMap.set(row.entityId, {
        entityId: row.entityId,
        type: row.type,
        label: row.label,
        points: [],
      });
    }
    entityMap.get(row.entityId)!.points.push(row);
  }

  res.json(
    Array.from(entityMap.values()).map((e) => ({
      entityId: e.entityId,
      type: e.type,
      label: e.label,
      points: e.points.map((p) => ({
        timestamp: new Date(p.timestamp).toISOString(),
        latitude: Number(p.latitude),
        longitude: Number(p.longitude),
        cameraId: p.cameraId,
        cameraName: p.cameraName,
        confidence: Number(p.confidence),
      })),
    }))
  );
});

router.get("/map/heatmap", async (req, res) => {
  const type = typeof req.query.type === "string" ? req.query.type : null;
  const typeCond = type ? sql`AND e.type = ${type}` : sql``;

  const result = await db.execute<{ lat: number; lng: number }>(sql`
    SELECT d.latitude AS lat, d.longitude AS lng
    FROM detections d
    JOIN entities e ON d.entity_id = e.id
    WHERE d.latitude IS NOT NULL AND d.longitude IS NOT NULL
      ${typeCond}
    ORDER BY d.frame_timestamp DESC
    LIMIT 2000
  `);

  res.json(result.rows.map((r) => ({
    lat: Number(r.lat),
    lng: Number(r.lng),
  })));
});

router.get("/map/cameras", async (req, res) => {
  const cameras = await db.select().from(camerasTable).orderBy(camerasTable.id);

  const result = await Promise.all(
    cameras.map(async (cam) => {
      const r = await db.execute<{ activeEntities: string }>(sql`
        SELECT COUNT(DISTINCT d.entity_id) as "activeEntities"
        FROM detections d
        JOIN videos v ON d.video_id = v.id
        WHERE v.camera_id = ${cam.id}
          AND d.frame_timestamp >= NOW() - INTERVAL '24 hours'
      `);
      return {
        id: cam.id,
        name: cam.name,
        latitude: cam.latitude,
        longitude: cam.longitude,
        status: cam.status,
        activeEntities: Number(r.rows[0]?.activeEntities ?? 0),
      };
    })
  );

  res.json(result);
});

export default router;
