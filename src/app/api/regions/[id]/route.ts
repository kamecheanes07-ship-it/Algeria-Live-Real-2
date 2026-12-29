import { eq } from "drizzle-orm";
import { regionsTable } from "@/lib/geo/store";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { db, regions } = await regionsTable();
  const [row] = await db.select({ data: regions.data }).from(regions).where(eq(regions.id, id));
  return row ? Response.json(row.data) : Response.json({ error: "Unknown region" }, { status: 404 });
}
