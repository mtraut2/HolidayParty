import { describe, expect, it } from "vitest";
import { seatGrid } from "./arrange";

const ids = Array.from({ length: 15 }, (_, i) => `p${i}`);
const find = (g: (string | null)[][], id: string) => {
  for (let r = 0; r < g.length; r++) {
    const c = g[r].indexOf(id);
    if (c >= 0) return { r, c };
  }
  throw new Error(`${id} not seated`);
};
const dist = (g: (string | null)[][], a: string, b: string) => {
  const x = find(g, a);
  const y = find(g, b);
  return Math.max(Math.abs(x.c - y.c), Math.abs(x.r - y.r));
};

describe("seatGrid", () => {
  it("seats everyone exactly once, in rows of the given width", () => {
    const g = seatGrid(ids, { p0: "p5", p1: "p5", p2: "p9", p3: "p9", p4: "p5", p9: "p5" }, 9);
    expect(g).toHaveLength(2);
    expect(g.every((row) => row.length === 9)).toBe(true);
    expect(g.flat().filter(Boolean).sort()).toEqual([...ids].sort());
  });

  it("two suspects: each stands in the front row with their throwers right around them", () => {
    const aims: Record<string, string> = {};
    ids.slice(2, 9).forEach((id) => (aims[id] = "p0"));
    ids.slice(9, 14).forEach((id) => (aims[id] = "p1"));
    aims.p1 = "p0";
    aims.p0 = "p14";
    const g = seatGrid(ids, aims, 9);
    expect(find(g, "p0").r).toBe(1);
    expect(find(g, "p1").r).toBe(1);
    for (const [from, to] of Object.entries(aims)) if (from !== "p0") expect(dist(g, from, to)).toBeLessThanOrEqual(2);
  });

  it("with no aims, everyone still gets a spot", () => {
    const g = seatGrid(ids, {}, 6);
    expect(g.flat().filter(Boolean)).toHaveLength(15);
  });

  it("copes with more suspects than fit side by side", () => {
    const aims = { p0: "p1", p2: "p1", p3: "p4", p5: "p4", p6: "p7", p8: "p7", p9: "p10", p11: "p10", p12: "p13", p14: "p13" };
    const g = seatGrid(ids, aims, 4);
    expect(g.flat().filter(Boolean).sort()).toEqual([...ids].sort());
  });
});
