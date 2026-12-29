import { jsonb, pgTable, text, timestamp, doublePrecision } from "drizzle-orm/pg-core";
import type { Region } from "@/lib/geo/types";

/** Cache of regions built on demand from OpenStreetMap + elevation data. */
export const regions = pgTable("regions", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  lat: doublePrecision("lat").notNull(),
  lon: doublePrecision("lon").notNull(),
  data: jsonb("data").$type<Region>().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
