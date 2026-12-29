import { db, hasDb } from "@/db";
import { sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

/**
 * The app is healthy without a database: regions are then cached in memory.
 * `db` tells the difference between "not configured" and "configured but down".
 */
export async function GET() {
  if (!hasDb) return Response.json({ ok: true, db: "memory", cache: 12 });
  try {
    await db.execute(sql`select 1`);
    return Response.json({ ok: true, db: "ok" });
  } catch {
    return Response.json({ ok: false, db: "unreachable" }, { status: 500 });
  }
}
