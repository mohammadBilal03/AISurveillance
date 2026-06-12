import { db } from "@workspace/db";
import { videosTable, entitiesTable, detectionsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "./logger";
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
): Promise<number> {
  const existing = await db
    .select({ id: entitiesTable.id })
    .from(entitiesTable)
    .where(eq(entitiesTable.reidId, reidId));

  if (existing.length > 0) {
    await db
      .update(entitiesTable)
      .set({ lastSeenAt: firstSeen, updatedAt: new Date() })
      .where(eq(entitiesTable.id, existing[0].id));
    return existing[0].id;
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

  return entity.id;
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
    .select({ latitude: (await import("@workspace/db")).camerasTable.latitude, longitude: (await import("@workspace/db")).camerasTable.longitude })
    .from((await import("@workspace/db")).camerasTable)
    .where(eq((await import("@workspace/db")).camerasTable.id, cameraId));

  const baseLat = cameraRows[0]?.latitude ?? 40.7128;
  const baseLng = cameraRows[0]?.longitude ?? -74.006;

  try {
    const totalFrames = Math.min(durationSeconds * 2, 200);
    const entityCount = Math.floor(randomBetween(2, 6));

    const entityIds: number[] = [];
    for (let e = 0; e < entityCount; e++) {
      const type = ENTITY_TYPES[Math.floor(Math.random() * ENTITY_TYPES.length)];
      const reidId = `reid-${type}-${randomUUID().slice(0, 8)}`;
      const firstSeen = new Date(Date.now() - durationSeconds * 1000 + e * 5000);
      const entityId = await getOrCreateEntity(type, reidId, firstSeen);
      entityIds.push(entityId);
    }

    const batchSize = 20;
    for (let frame = 0; frame < totalFrames; frame++) {
      if (frame % batchSize === 0) {
        const progress = Math.round((frame / totalFrames) * 90);
        await db
          .update(videosTable)
          .set({ processingProgress: progress })
          .where(eq(videosTable.id, videoId));
        await new Promise((r) => setTimeout(r, 100));
      }

      const frameTime = new Date(
        Date.now() -
          durationSeconds * 1000 +
          (frame / totalFrames) * durationSeconds * 1000
      );

      for (const entityId of entityIds) {
        if (Math.random() < 0.55) {
          const [entity] = await db
            .select({ type: entitiesTable.type })
            .from(entitiesTable)
            .where(eq(entitiesTable.id, entityId));

          await db.insert(detectionsTable).values({
            videoId,
            entityId,
            entityType: entity.type,
            frameTimestamp: frameTime,
            latitude: jitter(baseLat, 0.004),
            longitude: jitter(baseLng, 0.004),
            confidence: randomBetween(0.6, 0.99),
            bbox: JSON.stringify({
              x: Math.floor(randomBetween(0, 1200)),
              y: Math.floor(randomBetween(0, 700)),
              w: Math.floor(randomBetween(50, 200)),
              h: Math.floor(randomBetween(80, 300)),
            }),
          });
        }
      }
    }

    await db
      .update(videosTable)
      .set({ status: "completed", processingProgress: 100, updatedAt: new Date() })
      .where(eq(videosTable.id, videoId));

    logger.info({ videoId, entityCount }, "AI processing completed");
  } catch (err) {
    logger.error({ err, videoId }, "AI processing failed");
    await db
      .update(videosTable)
      .set({ status: "failed", errorMessage: String(err), updatedAt: new Date() })
      .where(eq(videosTable.id, videoId));
  }
}
