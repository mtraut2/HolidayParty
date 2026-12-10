import "server-only";
import postgres from "postgres";

declare global {
  var __sfSql: postgres.Sql | undefined;
}

function makeClient(): postgres.Sql {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. See .env.example.");
  const local = /localhost|127\.0\.0\.1/.test(url);
  return postgres(url, {
    // Supabase's transaction pooler (port 6543) does not support prepared statements.
    prepare: false,
    max: local ? 10 : 3,
    idle_timeout: 20,
    ssl: local ? false : "require",
    onnotice: () => {},
  });
}

export function sql(): postgres.Sql {
  if (!globalThis.__sfSql) globalThis.__sfSql = makeClient();
  return globalThis.__sfSql;
}

export type Tx = postgres.TransactionSql;
