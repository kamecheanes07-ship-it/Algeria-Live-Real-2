import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

// The prebaked regions need no database: the game runs (and the app builds)
// without PostgreSQL. On-demand region building uses it when configured.
const databaseUrl = process.env.DATABASE_URL;
export const hasDb = !!databaseUrl;

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
};

export const pool =
  globalForDb.__arenaNextJsPostgresqlPool ??
  new Pool({
    connectionString: databaseUrl ?? "postgres://postgres:postgres@127.0.0.1:5432/postgres",
    connectionTimeoutMillis: 3000,
  });

if (process.env.NODE_ENV !== "production") {
  globalForDb.__arenaNextJsPostgresqlPool = pool;
}

export const db = drizzle(pool);
