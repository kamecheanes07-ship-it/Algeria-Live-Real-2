import { pool, db, hasDb } from "@/db";
import { regions } from "@/db/schema";

let ready: Promise<unknown> | null = null;
/** Idempotent bootstrap so a fresh deployment needs no manual migration. */
export async function regionsTable() {
  if (!hasDb) throw new Error("PostgreSQL is not configured; using the in-memory region cache");
  ready ??= pool.query("CREATE TABLE IF NOT EXISTS regions (id text PRIMARY KEY, name text NOT NULL, lat double precision NOT NULL, lon double precision NOT NULL, data jsonb NOT NULL, created_at timestamp NOT NULL DEFAULT now())").catch((e) => { ready = null; throw e; });
  await ready;
  return { db, regions };
}
