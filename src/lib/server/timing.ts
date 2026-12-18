import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

type Marks = { start: number; last: number; parts: string[] };
const store = new AsyncLocalStorage<Marks>();

export function runTimed<T>(fn: () => Promise<T>): { marks: Marks; result: Promise<T> } {
  const now = Date.now();
  const marks: Marks = { start: now, last: now, parts: [] };
  return { marks, result: store.run(marks, fn) };
}

/** Records how long since the previous mark (for the Server-Timing header). */
export function mark(name: string) {
  const m = store.getStore();
  if (!m) return;
  const now = Date.now();
  m.parts.push(`${name};dur=${now - m.last}`);
  m.last = now;
}

export function serverTiming(m: Marks): string {
  return [...m.parts, `total;dur=${Date.now() - m.start}`].join(", ");
}
