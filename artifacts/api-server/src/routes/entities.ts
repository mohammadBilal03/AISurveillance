import { Router } from "express";
import { db } from "@workspace/db";
import { entitiesTable, detectionsTable } from "@workspace/db";
import { eq, sql, and, ilike, gte, lte } from "drizzle-orm";
import {
  GetEntityParams,
  UpdateEntityParams,
  UpdateEntityBody,
  ListEntitiesQueryParams,
  GetEntityTracksParams,
  GetEntitySightingsParams,
} from "@workspace/api-zod";

const router = Router();

router.get("/entities", async (req, res) => {
  const query = ListEntitiesQueryParams.parse(req.query);
  const limit = query.limit ?? 50;
  const offset = query.offset ?? 0;

  const conditions = [];
  if (query.type) conditions.push(eq(entitiesTable.type, query.type));
  if (query.query) conditions.push(ilike(entitiesTable.label, `%${query.query}%`));
  if (query.startTime) conditions.push(gte(entitiesTable.firstSeenAt, new Date(query.startTime)));
  if (query.endTime) conditions.push(lte(entitiesTable.lastSeenAt, new Date(query.endTime)));

  const entities = await db
    .select()
    .from(entitiesTable)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .limit(limit)
    .offset(offset)
    .orderBy(entitiesTable.lastSeenAt);

  const result = await Promise.all(
    entities.map(async (e) => {
      const [dcRes, ccRes] = await Promise.all([
        db.execute<{ detectionCount: string }>(
          sql`SELECT COUNT(*) as "detectionCount" FROM detections WHERE entity_id = ${e.id}`
        ),
        db.execute<{ cameraCount: string }>(
          sql`SELECT COUNT(DISTINCT c.id) as "cameraCount" 
              FROM detections d 
              JOIN videos v ON d.video_id = v.id 
              JOIN cameras c ON v.camera_id = c.id 
              WHERE d.entity_id = ${e.id}`
        ),
      ]);
      return {
        ...e,
        firstSeenAt: e.firstSeenAt.toISOString(),
        lastSeenAt: e.lastSeenAt.toISOString(),
        createdAt: e.createdAt.toISOString(),
        detectionCount: Number(dcRes.rows[0]?.detectionCount ?? 0),
        cameraCount: Number(ccRes.rows[0]?.cameraCount ?? 0),
      };
    })
  );

  res.json(result);
});

router.get("/entities/:id", async (req, res) => {
  const { id } = GetEntityParams.parse(req.params);
  const [entity] = await db
    .select()
    .from(entitiesTable)
    .where(eq(entitiesTable.id, id));

  if (!entity) {
    res.status(404).json({ error: "Entity not found" });
    return;
  }

  const [dcRes, ccRes] = await Promise.all([
    db.execute<{ detectionCount: string }>(
      sql`SELECT COUNT(*) as "detectionCount" FROM detections WHERE entity_id = ${id}`
    ),
    db.execute<{ cameraCount: string }>(
      sql`SELECT COUNT(DISTINCT c.id) as "cameraCount" 
          FROM detections d 
          JOIN videos v ON d.video_id = v.id 
          JOIN cameras c ON v.camera_id = c.id 
          WHERE d.entity_id = ${id}`
    ),
  ]);

  res.json({
    ...entity,
    firstSeenAt: entity.firstSeenAt.toISOString(),
    lastSeenAt: entity.lastSeenAt.toISOString(),
    createdAt: entity.createdAt.toISOString(),
    detectionCount: Number(dcRes.rows[0]?.detectionCount ?? 0),
    cameraCount: Number(ccRes.rows[0]?.cameraCount ?? 0),
  });
});

router.patch("/entities/:id", async (req, res) => {
  const { id } = UpdateEntityParams.parse(req.params);
  const body = UpdateEntityBody.parse(req.body);

  const updates: Partial<typeof entitiesTable.$inferInsert> = {};
  if (body.label !== undefined) updates.label = body.label;
  if (body.notes !== undefined) updates.notes = body.notes;

  const [entity] = await db
    .update(entitiesTable)
    .set({ ...updates, updatedAt: new Date() })
    .where(eq(entitiesTable.id, id))
    .returning();

  if (!entity) {
    res.status(404).json({ error: "Entity not found" });
    return;
  }

  res.json({
    ...entity,
    firstSeenAt: entity.firstSeenAt.toISOString(),
    lastSeenAt: entity.lastSeenAt.toISOString(),
    createdAt: entity.createdAt.toISOString(),
    detectionCount: 0,
    cameraCount: 0,
  });
});

router.get("/entities/:id/tracks", async (req, res) => {
  const { id } = GetEntityTracksParams.parse(req.params);

  const result = await db.execute<{
    frameTimestamp: Date;
    latitude: number | null;
    longitude: number | null;
    cameraId: number;
    cameraName: string | null;
    confidence: number;
  }>(sql`
    SELECT d.frame_timestamp as "frameTimestamp", d.latitude, d.longitude,
           c.id as "cameraId", c.name as "cameraName", d.confidence
    FROM detections d
    JOIN videos v ON d.video_id = v.id
    JOIN cameras c ON v.camera_id = c.id
    WHERE d.entity_id = ${id}
      AND d.latitude IS NOT NULL
      AND d.longitude IS NOT NULL
    ORDER BY d.frame_timestamp ASC
  `);

  res.json(
    result.rows.map((r) => ({
      timestamp: new Date(r.frameTimestamp).toISOString(),
      latitude: r.latitude!,
      longitude: r.longitude!,
      cameraId: r.cameraId,
      cameraName: r.cameraName,
      confidence: Number(r.confidence),
    }))
  );
});

router.get("/entities/:id/sightings", async (req, res) => {
  const { id } = GetEntitySightingsParams.parse(req.params);

  const result = await db.execute<{
    cameraId: number;
    cameraName: string;
    latitude: number;
    longitude: number;
    timestamp: Date;
    detectionId: number;
    confidence: number;
  }>(sql`
    SELECT DISTINCT ON (c.id, DATE_TRUNC('minute', d.frame_timestamp))
           c.id as "cameraId", c.name as "cameraName",
           c.latitude, c.longitude,
           d.frame_timestamp as "timestamp",
           d.id as "detectionId", d.confidence
    FROM detections d
    JOIN videos v ON d.video_id = v.id
    JOIN cameras c ON v.camera_id = c.id
    WHERE d.entity_id = ${id}
    ORDER BY c.id, DATE_TRUNC('minute', d.frame_timestamp), d.frame_timestamp ASC
  `);

  res.json(
    result.rows.map((r) => ({
      cameraId: r.cameraId,
      cameraName: r.cameraName,
      latitude: Number(r.latitude),
      longitude: Number(r.longitude),
      timestamp: new Date(r.timestamp).toISOString(),
      detectionId: r.detectionId,
      confidence: Number(r.confidence),
    }))
  );
});

export default router;
