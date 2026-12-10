// Applies every SQL file in supabase/migrations to DATABASE_URL, in order.
// Usage: DATABASE_URL=... npm run db:migrate   (or put DATABASE_URL in .env.local)
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";

function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadEnvFile(".env.local");
loadEnvFile(".env");

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}
const local = /localhost|127\.0\.0\.1/.test(url);
const sql = postgres(url, { ssl: local ? false : "require", prepare: false, max: 1, onnotice: () => {} });
const dir = path.join(process.cwd(), "supabase", "migrations");
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
try {
  for (const f of files) {
    process.stdout.write(`Applying ${f}… `);
    await sql.unsafe(fs.readFileSync(path.join(dir, f), "utf8"));
    console.log("done");
  }
} finally {
  await sql.end();
}
