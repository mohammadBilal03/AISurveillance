import { Router } from "express";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { GetActivityFeedQueryParams } from "@workspace/api-zod";

const router = Router();

router.get("/stats/dashboard", async (req, res) => {
  const [camResult, videoResult, entityResult, detectionResult] = await Promise.all([
    db.execute<{ totalCameras: string; activeCameras: string }>(sql`
      SELECT COUNT(*) as "totalCameras",
             COUNT(*) FILTER (WHERE status = 'active') as "activeCameras"
      FROM cameras
    `),
    db.execute<{ totalVideos: string; processedVideos: string; processingQueue: string }>(sql`
      SELECT COUNT(*) as "totalVideos",
             COUNT(*) FILTER (WHERE status = 'completed') as "processedVideos",
             COUNT(*) FILTER (WHERE status IN ('pending', 'processing')) as "processingQueue"
      FROM videos
    `),
    db.execute<{ totalEntities: string; personCount: string; vehicleCount: string; objectCount: string }>(sql`
      SELECT COUNT(*) as "totalEntities",
             COUNT(*) FILTER (WHERE type = 'person') as "personCount",
             COUNT(*) FILTER (WHERE type = 'vehicle') as "vehicleCount",
             COUNT(*) FILTER (WHERE type = 'object') as "objectCount"
      FROM entities
    `),
    db.execute<{ totalDetections: string; recentDetections: string }>(sql`
      SELECT COUNT(*) as "totalDetections",
             COUNT(*) FILTER (WHERE frame_timestamp >= NOW() - INTERVAL '24 hours') as "recentDetections"
      FROM detections
    `),
  ]);

  const camStats = camResult.rows[0];
  const videoStats = videoResult.rows[0];
  const entityStats = entityResult.rows[0];
  const detectionStats = detectionResult.rows[0];

  res.json({
    totalCameras: Number(camStats.totalCameras),
    activeCameras: Number(camStats.activeCameras),
    totalVideos: Number(videoStats.totalVideos),
    processedVideos: Number(videoStats.processedVideos),
    processingQueue: Number(videoStats.processingQueue),
    totalEntities: Number(entityStats.totalEntities),
    personCount: Number(entityStats.personCount),
    vehicleCount: Number(entityStats.vehicleCount),
    objectCount: Number(entityStats.objectCount),
    totalDetections: Number(detectionStats.totalDetections),
    recentDetections: Number(detectionStats.recentDetections),
  });
});

router.get("/stats/activity", async (req, res) => {
  const query = GetActivityFeedQueryParams.parse(req.query);
  const limit = query.limit ?? 20;

  const result = await db.execute<{
    id: number;
    entityType: string | null;
    cameraName: string | null;
    timestamp: Date;
    confidence: number;
  }>(sql`
    SELECT d.id, e.type as "entityType", c.name as "cameraName",
           d.frame_timestamp as "timestamp", d.confidence
    FROM detections d
    JOIN entities e ON d.entity_id = e.id
    JOIN videos v ON d.video_id = v.id
    JOIN cameras c ON v.camera_id = c.id
    ORDER BY d.frame_timestamp DESC
    LIMIT ${limit}
  `);

  const items = result.rows.map((r) => ({
    id: r.id,
    type: "detection" as const,
    message: `${r.entityType ?? "entity"} detected at ${r.cameraName ?? "unknown camera"} (${Math.round(Number(r.confidence) * 100)}% confidence)`,
    entityType: r.entityType,
    cameraName: r.cameraName,
    timestamp: new Date(r.timestamp).toISOString(),
  }));

  res.json(items);
});

router.get("/stats/entity-counts", async (req, res) => {
  const [byTypeResult, byHourResult] = await Promise.all([
    db.execute<{ type: string; count: string }>(sql`
      SELECT type, COUNT(*) as count FROM entities GROUP BY type
    `),
    db.execute<{ hour: Date; count: string }>(sql`
      SELECT DATE_TRUNC('hour', frame_timestamp) as hour, COUNT(*) as count
      FROM detections
      WHERE frame_timestamp >= NOW() - INTERVAL '24 hours'
      GROUP BY DATE_TRUNC('hour', frame_timestamp)
      ORDER BY hour ASC
    `),
  ]);

  res.json({
    byType: byTypeResult.rows.map((r) => ({ type: r.type, count: Number(r.count) })),
    byHour: byHourResult.rows.map((r) => ({
      hour: new Date(r.hour).toISOString(),
      count: Number(r.count),
    })),
  });
});

export default router;
