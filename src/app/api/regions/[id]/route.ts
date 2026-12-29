import { eq } from "drizzle-orm";
import { regionsTable } from "@/lib/geo/store";
import { memoryGet } from "@/lib/geo/memory";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const cached = memoryGet(id);
  if (cached) return Response.json(cached);
  try {
    const { db, regions } = await regionsTable();
    const [row] = await db.select({ data: regions.data }).from(regions).where(eq(regions.id, id));
    if (row) return Response.json(row.data);
  } catch {
    // No database configured: fall through to the 404.
  }
  return Response.json({ error: "Unknown region" }, { status: 404 });
}
