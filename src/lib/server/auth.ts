import "server-only";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export function newToken(): string {
  return randomBytes(24).toString("base64url");
}

export function newPin(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hashSecret(value: string, salt = ""): string {
  return createHash("sha256").update(`${salt}:${value}`).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export function checkAdminPassword(given: string | null): boolean {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || !given) return false;
  return safeEqual(hashSecret(given), hashSecret(expected));
}
