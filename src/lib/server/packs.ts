import "server-only";
import defaults from "@/data/word-packs.json";
import type { PackSummary } from "@/lib/game/types";
import { sql, type Tx } from "./db";

export type PackWord = { word: string; alternates?: string[] };
export type WordPack = { id: string; name: string; category: string; words: PackWord[] };

export const DEFAULT_PACKS = (defaults as { packs: WordPack[] }).packs;

type Q = Tx | ReturnType<typeof sql>;

/**
 * Seeds the word_packs table from src/data/word-packs.json the first time it is empty,
 * and adds built-in packs that were introduced later (by id). Existing packs, including
 * edits made on the admin page, are never overwritten.
 */
async function ensureSeeded(q: Q) {
  const rows = await q<{ id: string; sort_order: number }[]>`select id, sort_order from snowball.word_packs`;
  if (rows.length === 0) return writePacks(q, DEFAULT_PACKS);
  const have = new Set(rows.map((r) => r.id));
  let next = Math.max(...rows.map((r) => r.sort_order)) + 1; // new packs go at the end of the list
  for (const p of DEFAULT_PACKS) {
    if (have.has(p.id)) continue;
    const i = next++;
    await q`
      insert into snowball.word_packs (id, name, category, words, sort_order, updated_at)
      values (${p.id}, ${p.name}, ${p.category}, ${q.json(p.words as never)}, ${i}, now())
      on conflict (id) do nothing`;
  }
}

export async function writePacks(q: Q, packs: WordPack[]) {
  const ids = packs.map((p) => p.id);
  await q`delete from snowball.word_packs where not (id = any(${ids}))`;
  for (const [i, p] of packs.entries()) {
    await q`
      insert into snowball.word_packs (id, name, category, words, sort_order, updated_at)
      values (${p.id}, ${p.name}, ${p.category}, ${q.json(p.words as never)}, ${i}, now())
      on conflict (id) do update set name = excluded.name, category = excluded.category,
        words = excluded.words, sort_order = excluded.sort_order, updated_at = now()`;
  }
}

export async function loadPacks(q: Q = sql()): Promise<WordPack[]> {
  await ensureSeeded(q);
  const rows = await q<WordPack[]>`select id, name, category, words from snowball.word_packs order by sort_order, name`;
  return rows.map((r) => ({ ...r, words: r.words ?? [] }));
}

export function summarize(packs: WordPack[]): PackSummary[] {
  return packs.map((p) => ({ id: p.id, name: p.name, category: p.category, count: p.words.length }));
}

/** Validates and cleans a pack list coming from the admin page. Returns an error string or the packs. */
export function validatePacks(input: unknown): WordPack[] | string {
  if (!input || typeof input !== "object" || !Array.isArray((input as { packs?: unknown }).packs))
    return 'Expected { "packs": [...] }';
  const out: WordPack[] = [];
  const seen = new Set<string>();
  for (const raw of (input as { packs: unknown[] }).packs) {
    const p = raw as Partial<WordPack>;
    const id = String(p.id ?? "").trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
    const name = String(p.name ?? "").trim();
    const category = String(p.category ?? "").trim();
    if (!id || !name || !category) return "Every pack needs an id, a name and a category.";
    if (seen.has(id)) return `Two packs share the id "${id}".`;
    seen.add(id);
    if (!Array.isArray(p.words)) return `Pack "${name}" has no words list.`;
    const words: PackWord[] = [];
    const seenWords = new Set<string>();
    for (const w of p.words as unknown[]) {
      const ww = (typeof w === "string" ? { word: w } : w) as Partial<PackWord>;
      const word = String(ww.word ?? "").trim();
      if (!word || seenWords.has(word.toLowerCase())) continue;
      seenWords.add(word.toLowerCase());
      const alternates = Array.isArray(ww.alternates)
        ? ww.alternates.map((a) => String(a).trim()).filter(Boolean)
        : [];
      words.push(alternates.length ? { word, alternates } : { word });
    }
    out.push({ id, name: name.slice(0, 40), category: category.slice(0, 40), words });
  }
  if (out.length === 0) return "Keep at least one pack.";
  return out;
}
