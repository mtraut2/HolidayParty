import "server-only";
import postgres from "postgres";
import { attachDatabasePool } from "@vercel/functions";

declare global {
  var __sfSql: postgres.Sql | undefined;
}

function makeClient(): postgres.Sql {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. See .env.example.");
  const local = /localhost|127\.0\.0\.1/.test(url);
  const client = postgres(url, {
    // Supabase's transaction pooler (port 6543) does not support prepared statements.
    prepare: false,
    // Supavisor (transaction mode) can lose replies to pipelined queries, which
    // hangs every request queued on that connection. One query per connection at a time.
    max_pipeline: 1,
    max: local ? 10 : 5,
    // Short idle timeout + attachDatabasePool: idle connections are closed before
    // Vercel freezes the instance, so a thawed instance never reuses a dead socket.
    idle_timeout: 5,
    max_lifetime: 60 * 5,
    connect_timeout: 10,
    ssl: local ? false : "require",
    onnotice: () => {},
  });
  attachDatabasePool(client);
  return client;
}

export function sql(): postgres.Sql {
  if (!globalThis.__sfSql) globalThis.__sfSql = makeClient();
  return globalThis.__sfSql;
}

/** Connection pool counters, for diagnostics (no secrets). */
export function poolStats() {
  return globalThis.__sfSql?.stats ?? null;
}

/** Drops this instance's connections (e.g. after a hang) so the next query starts fresh. */
export function resetSql() {
  const old = globalThis.__sfSql;
  globalThis.__sfSql = undefined;
  old?.end({ timeout: 2 }).catch(() => {});
}

const TRANSIENT = new Set([
  "40001", // serialization failure
  "40P01", // deadlock
  "57P01", // admin shutdown
  "08000", "08003", "08006", "08001", "08004",
  "CONNECTION_CLOSED", "CONNECTION_ENDED", "CONNECTION_DESTROYED", "CONNECT_TIMEOUT",
  "ECONNRESET", "ETIMEDOUT", "EPIPE",
]);

export function isTransient(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return !!code && TRANSIENT.has(code);
}

export type Tx = postgres.TransactionSql;
