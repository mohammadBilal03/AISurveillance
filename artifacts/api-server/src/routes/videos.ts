import { Router } from "express";
import fs from "fs";
import { db } from "@workspace/db";
import { videosTable, camerasTable, detectionsTable } from "@workspace/db";
import { eq, sql, and } from "drizzle-orm";
import {
  IngestVideoBody,
  GetVideoParams,
  DeleteVideoParams,
  ProcessVideoParams,
  GetVideoDetectionsParams,
  GetVideoDetectionsQueryParams,
  ListVideosQueryParams,
} from "@workspace/api-zod";
import { simulateProcessing } from "../lib/ai-processor";
import { videoUpload } from "../lib/upload";

const router = Router();

router.get("/videos", async (req, res) => {
  const query = ListVideosQueryParams.parse(req.query);
  const limit = query.limit ?? 50;
  const offset = query.offset ?? 0;

  const videos = await db
    .select({
      id: videosTable.id,
      cameraId: videosTable.cameraId,
      cameraName: camerasTable.name,
      filename: videosTable.filename,
      filePath: videosTable.filePath,
      fileSize: videosTable.fileSize,
      durationSeconds: videosTable.durationSeconds,
      recordedAt: videosTable.recordedAt,
      status: videosTable.status,
      processingProgress: videosTable.processingProgress,
      errorMessage: videosTable.errorMessage,
      createdAt: videosTable.createdAt,
    })
    .from(videosTable)
    .leftJoin(camerasTable, eq(videosTable.cameraId, camerasTable.id))
    .where(
      and(
        query.cameraId ? eq(videosTable.cameraId, query.cameraId) : undefined,
        query.status ? eq(videosTable.status, query.status) : undefined
      )
    )
    .limit(limit)
    .offset(offset)
    .orderBy(videosTable.createdAt);

  const result = await Promise.all(
    videos.map(async (v) => {
      const [dcRes, ecRes] = await Promise.all([
        db.execute<{ detectionCount: string }>(
          sql`SELECT COUNT(*) as "detectionCount" FROM detections WHERE video_id = ${v.id}`
        ),
        db.execute<{ entityCount: string }>(
          sql`SELECT COUNT(DISTINCT entity_id) as "entityCount" FROM detections WHERE video_id = ${v.id}`
        ),
      ]);
      return {
        ...v,
        recordedAt: v.recordedAt?.toISOString() ?? null,
        createdAt: v.createdAt.toISOString(),
        detectionCount: Number(dcRes.rows[0]?.detectionCount ?? 0),
        entityCount: Number(ecRes.rows[0]?.entityCount ?? 0),
      };
    })
  );

  res.json(result);
});

router.post("/videos", async (req, res) => {
  const body = IngestVideoBody.parse(req.body);
  const [video] = await db
    .insert(videosTable)
    .values({
      cameraId: body.cameraId,
      filename: body.filename,
      filePath: body.filePath,
      fileSize: body.fileSize,
      durationSeconds: body.durationSeconds,
      recordedAt: body.recordedAt ? new Date(body.recordedAt) : null,
      status: "pending",
    })
    .returning();

  res.status(201).json({
    ...video,
    cameraName: null,
    recordedAt: video.recordedAt?.toISOString() ?? null,
    createdAt: video.createdAt.toISOString(),
    detectionCount: 0,
    entityCount: 0,
  });
});

router.post("/videos/upload", videoUpload.single("file"), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: "No file uploaded" });
    return;
  }

  const cameraId = Number(req.body.cameraId);
  if (!cameraId || isNaN(cameraId)) {
    fs.unlinkSync(req.file.path);
    res.status(400).json({ error: "cameraId is required" });
    return;
  }

  const autoProcess = req.body.autoProcess === "true";

  const [video] = await db
    .insert(videosTable)
    .values({
      cameraId,
      filename: req.file.originalname,
      filePath: req.file.path,
      fileSize: req.file.size,
      status: "pending",
    })
    .returning();

  if (autoProcess) {
    await db
      .update(videosTable)
      .set({ status: "processing", processingProgress: 0, updatedAt: new Date() })
      .where(eq(videosTable.id, video.id));

    simulateProcessing(video.id, cameraId, 60).catch(() => {});
  }

  res.status(201).json({
    ...video,
    status: autoProcess ? "processing" : "pending",
    cameraName: null,
    recordedAt: null,
    createdAt: video.createdAt.toISOString(),
    detectionCount: 0,
    entityCount: 0,
    fileSize: req.file.size,
  });
});

router.get("/videos/:id", async (req, res) => {
  const { id } = GetVideoParams.parse(req.params);
  const [video] = await db
    .select({
      id: videosTable.id,
      cameraId: videosTable.cameraId,
      cameraName: camerasTable.name,
      filename: videosTable.filename,
      filePath: videosTable.filePath,
      fileSize: videosTable.fileSize,
      durationSeconds: videosTable.durationSeconds,
      recordedAt: videosTable.recordedAt,
      status: videosTable.status,
      processingProgress: videosTable.processingProgress,
      errorMessage: videosTable.errorMessage,
      createdAt: videosTable.createdAt,
    })
    .from(videosTable)
    .leftJoin(camerasTable, eq(videosTable.cameraId, camerasTable.id))
    .where(eq(videosTable.id, id));

  if (!video) {
    res.status(404).json({ error: "Video not found" });
    return;
  }

  const [dcRes, ecRes] = await Promise.all([
    db.execute<{ detectionCount: string }>(
      sql`SELECT COUNT(*) as "detectionCount" FROM detections WHERE video_id = ${id}`
    ),
    db.execute<{ entityCount: string }>(
      sql`SELECT COUNT(DISTINCT entity_id) as "entityCount" FROM detections WHERE video_id = ${id}`
    ),
  ]);

  res.json({
    ...video,
    recordedAt: video.recordedAt?.toISOString() ?? null,
    createdAt: video.createdAt.toISOString(),
    detectionCount: Number(dcRes.rows[0]?.detectionCount ?? 0),
    entityCount: Number(ecRes.rows[0]?.entityCount ?? 0),
  });
});

router.delete("/videos/:id", async (req, res) => {
  const { id } = DeleteVideoParams.parse(req.params);
  await db.delete(videosTable).where(eq(videosTable.id, id));
  res.status(204).send();
});

router.post("/videos/:id/process", async (req, res) => {
  const { id } = ProcessVideoParams.parse(req.params);
  const [video] = await db
    .select()
    .from(videosTable)
    .where(eq(videosTable.id, id));

  if (!video) {
    res.status(404).json({ error: "Video not found" });
    return;
  }

  await db
    .update(videosTable)
    .set({ status: "processing", processingProgress: 0, updatedAt: new Date() })
    .where(eq(videosTable.id, id));

  const startedAt = new Date();
  simulateProcessing(id, video.cameraId, video.durationSeconds ?? 60).catch(() => {});

  res.status(202).json({
    videoId: id,
    status: "processing",
    startedAt: startedAt.toISOString(),
    estimatedSeconds: Math.ceil((video.durationSeconds ?? 60) / 10),
  });
});

router.get("/videos/:id/detections", async (req, res) => {
  const { id } = GetVideoDetectionsParams.parse(req.params);
  const query = GetVideoDetectionsQueryParams.parse(req.query);

  const rows = await db
    .select()
    .from(detectionsTable)
    .where(
      and(
        eq(detectionsTable.videoId, id),
        query.entityType ? eq(detectionsTable.entityType, query.entityType) : undefined
      )
    )
    .orderBy(detectionsTable.frameTimestamp);

  res.json(
    rows.map((d) => ({
      ...d,
      frameTimestamp: d.frameTimestamp.toISOString(),
      createdAt: d.createdAt.toISOString(),
    }))
  );
});

export default router;
