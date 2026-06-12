import { Router } from "express";
import { db } from "@workspace/db";
import { camerasTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import {
  CreateCameraBody,
  UpdateCameraBody,
  GetCameraParams,
  UpdateCameraParams,
  DeleteCameraParams,
} from "@workspace/api-zod";

const router = Router();

router.get("/cameras", async (req, res) => {
  const cameras = await db
    .select({
      id: camerasTable.id,
      name: camerasTable.name,
      location: camerasTable.location,
      latitude: camerasTable.latitude,
      longitude: camerasTable.longitude,
      streamUrl: camerasTable.streamUrl,
      status: camerasTable.status,
      createdAt: camerasTable.createdAt,
    })
    .from(camerasTable)
    .orderBy(camerasTable.createdAt);

  const result = await Promise.all(
    cameras.map(async (cam) => {
      const r = await db.execute<{ count: string }>(
        sql`SELECT COUNT(*) as count FROM videos WHERE camera_id = ${cam.id}`
      );
      return {
        ...cam,
        videoCount: Number(r.rows[0]?.count ?? 0),
        createdAt: cam.createdAt.toISOString(),
      };
    })
  );

  res.json(result);
});

router.post("/cameras", async (req, res) => {
  const body = CreateCameraBody.parse(req.body);
  const [camera] = await db
    .insert(camerasTable)
    .values({
      name: body.name,
      location: body.location,
      latitude: body.latitude,
      longitude: body.longitude,
      streamUrl: body.streamUrl,
      status: body.status ?? "active",
    })
    .returning();

  res.status(201).json({ ...camera, videoCount: 0, createdAt: camera.createdAt.toISOString() });
});

router.get("/cameras/:id", async (req, res) => {
  const { id } = GetCameraParams.parse(req.params);
  const [camera] = await db
    .select()
    .from(camerasTable)
    .where(eq(camerasTable.id, id));

  if (!camera) {
    res.status(404).json({ error: "Camera not found" });
    return;
  }

  const r = await db.execute<{ count: string }>(
    sql`SELECT COUNT(*) as count FROM videos WHERE camera_id = ${id}`
  );

  res.json({
    ...camera,
    videoCount: Number(r.rows[0]?.count ?? 0),
    createdAt: camera.createdAt.toISOString(),
  });
});

router.patch("/cameras/:id", async (req, res) => {
  const { id } = UpdateCameraParams.parse(req.params);
  const body = UpdateCameraBody.parse(req.body);

  const updates: Partial<typeof camerasTable.$inferInsert> = {};
  if (body.name !== undefined) updates.name = body.name;
  if (body.location !== undefined) updates.location = body.location;
  if (body.latitude !== undefined) updates.latitude = body.latitude;
  if (body.longitude !== undefined) updates.longitude = body.longitude;
  if (body.streamUrl !== undefined) updates.streamUrl = body.streamUrl;
  if (body.status !== undefined) updates.status = body.status;

  const [camera] = await db
    .update(camerasTable)
    .set({ ...updates, updatedAt: new Date() })
    .where(eq(camerasTable.id, id))
    .returning();

  if (!camera) {
    res.status(404).json({ error: "Camera not found" });
    return;
  }

  res.json({ ...camera, videoCount: 0, createdAt: camera.createdAt.toISOString() });
});

router.delete("/cameras/:id", async (req, res) => {
  const { id } = DeleteCameraParams.parse(req.params);
  await db.delete(camerasTable).where(eq(camerasTable.id, id));
  res.status(204).send();
});

export default router;
