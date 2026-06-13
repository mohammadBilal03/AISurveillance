import { db } from "@workspace/db";
import { videosTable, entitiesTable, detectionsTable, camerasTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "./logger";
import { broadcast } from "./ws";
import { randomUUID } from "crypto";

const ENTITY_TYPES = ["person", "vehicle", "object"] as const;

function randomBetween(min: number, max: number): number {
  return Math.random() * (max - min) + min;
}

function jitter(base: number, spread: number): number {
  return base + (Math.random() - 0.5) * spread;
}

async function getOrCreateEntity(
  type: string,
  reidId: string,
  firstSeen: Date
): Promise<{ id: number; isNew: boolean }> {
  const existing = await db
    .select({ id: entitiesTable.id })
    .from(entitiesTable)
    .where(eq(entitiesTable.reidId, reidId));

  if (existing.length > 0) {
    await db
      .update(entitiesTable)
      .set({ lastSeenAt: firstSeen, updatedAt: new Date() })
      .where(eq(entitiesTable.id, existing[0].id));
    return { id: existing[0].id, isNew: false };
  }

  const [entity] = await db
    .insert(entitiesTable)
    .values({
      type,
      reidId,
      firstSeenAt: firstSeen,
      lastSeenAt: firstSeen,
    })
    .returning({ id: entitiesTable.id });

  return { id: entity.id, isNew: true };
}

/**
 * Simulates AI processing of a video: generates synthetic detections and entities.
 * In production, replace with actual YOLOv8 / ReID pipeline calls.
 *
 * Integration point: replace the loop below with:
 *   1. Download video from filePath
 *   2. Run YOLOv8 inference frame-by-frame
 *   3. Apply ReID model to assign stable reidId
 *   4. Project pixel (x,y) to GPS via camera calibration matrix
 *   5. Write results via db.insert(detectionsTable) as below
 */
export async function simulateProcessing(
  videoId: number,
  cameraId: number,
  durationSeconds: number
): Promise<void> {
  const cameraRows = await db
    .select({ latitude: camerasTable.latitude, longitude: camerasTable.longitude, name: camerasTable.name })
    .from(camerasTable)
    .where(eq(camerasTable.id, cameraId));

  const baseLat = cameraRows[0]?.latitude ?? 40.7128;
  const baseLng = cameraRows[0]?.longitude ?? -74.006;
  const cameraName = cameraRows[0]?.name ?? `Camera ${cameraId}`;

  try {
    const totalFrames = Math.min(durationSeconds * 2, 200);
    const entityCount = Math.floor(randomBetween(2, 6));

    const entityMeta: Array<{ id: number; type: string; reidId: string }> = [];

    for (let e = 0; e < entityCount; e++) {
      const type = ENTITY_TYPES[Math.floor(Math.random() * ENTITY_TYPES.length)];
      const reidId = `reid-${type}-${randomUUID().slice(0, 8)}`;
      const firstSeen = new Date(Date.now() - durationSeconds * 1000 + e * 5000);
      const { id, isNew } = await getOrCreateEntity(type, reidId, firstSeen);

      entityMeta.push({ id, type, reidId });

      if (isNew) {
        broadcast({ type: "entity_new", entityId: id, entityType: type, reidId });
      }
    }

    const batchSize = 20;
    let activityCounter = Date.now();

    for (let frame = 0; frame < totalFrames; frame++) {
      const isBatchBoundary = frame % batchSize === 0;

      if (isBatchBoundary) {
        const progress = Math.round((frame / totalFrames) * 90);
        await db
          .update(videosTable)
          .set({ processingProgress: progress })
          .where(eq(videosTable.id, videoId));

        broadcast({ type: "video_progress", videoId, progress });
        await new Promise((r) => setTimeout(r, 100));
      }

      const frameTime = new Date(
        Date.now() -
          durationSeconds * 1000 +
          (frame / totalFrames) * durationSeconds * 1000
      );

      for (const entity of entityMeta) {
        if (Math.random() < 0.55) {
          const lat = jitter(baseLat, 0.004);
          const lng = jitter(baseLng, 0.004);
          const confidence = randomBetween(0.6, 0.99);

          await db.insert(detectionsTable).values({
            videoId,
            entityId: entity.id,
            entityType: entity.type,
            frameTimestamp: frameTime,
            latitude: lat,
            longitude: lng,
            confidence,
            bbox: JSON.stringify({
              x: Math.floor(randomBetween(0, 1200)),
              y: Math.floor(randomBetween(0, 700)),
              w: Math.floor(randomBetween(50, 200)),
              h: Math.floor(randomBetween(80, 300)),
            }),
          });

          broadcast({
            type: "detection",
            entityId: entity.id,
            entityType: entity.type,
            latitude: lat,
            longitude: lng,
            frameTimestamp: frameTime.toISOString(),
            confidence,
            videoId,
            cameraId,
          });

          if (isBatchBoundary) {
            const typeLabel = entity.type.charAt(0).toUpperCase() + entity.type.slice(1);
            broadcast({
              type: "activity",
              id: ++activityCounter,
              message: `${typeLabel} detected near ${cameraName} (conf: ${confidence.toFixed(2)})`,
              entityType: entity.type,
              timestamp: frameTime.toISOString(),
            });
          }
        }
      }
    }

    await db
      .update(videosTable)
      .set({ status: "completed", processingProgress: 100, updatedAt: new Date() })
      .where(eq(videosTable.id, videoId));

    broadcast({ type: "video_complete", videoId });
    logger.info({ videoId, entityCount }, "AI processing completed");
  } catch (err) {
    logger.error({ err, videoId }, "AI processing failed");
    await db
      .update(videosTable)
      .set({ status: "failed", errorMessage: String(err), updatedAt: new Date() })
      .where(eq(videosTable.id, videoId));

    broadcast({ type: "video_failed", videoId, error: String(err) });
  }
}
