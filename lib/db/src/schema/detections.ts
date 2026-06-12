import { pgTable, serial, integer, text, real, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { videosTable } from "./videos";
import { entitiesTable } from "./entities";

export const detectionsTable = pgTable("detections", {
  id: serial("id").primaryKey(),
  videoId: integer("video_id").notNull().references(() => videosTable.id, { onDelete: "cascade" }),
  entityId: integer("entity_id").notNull().references(() => entitiesTable.id, { onDelete: "cascade" }),
  entityType: text("entity_type").notNull(), // person | vehicle | object
  frameTimestamp: timestamp("frame_timestamp").notNull(),
  latitude: real("latitude"),
  longitude: real("longitude"),
  confidence: real("confidence").notNull().default(0),
  bbox: text("bbox"), // JSON string: {x, y, w, h}
  attributes: text("attributes"), // JSON string: extra attributes
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertDetectionSchema = createInsertSchema(detectionsTable).omit({
  id: true,
  createdAt: true,
});

export type InsertDetection = z.infer<typeof insertDetectionSchema>;
export type Detection = typeof detectionsTable.$inferSelect;
