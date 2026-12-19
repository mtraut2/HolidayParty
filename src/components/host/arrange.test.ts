import { describe, expect, it } from "vitest";
import { clusterOrder, snakeRows } from "./arrange";

const ids = "abcdefghij".split("");

describe("clusterOrder", () => {
  it("keeps everyone exactly once", () => {
    const aims = { a: "e", b: "e", c: "a", d: "j", f: "g", g: "f", h: "e", i: "i" };
    const out = clusterOrder(ids, aims);
    expect([...out].sort()).toEqual(ids);
  });

  it("seats throwers right beside their target", () => {
    const out = clusterOrder(ids, { a: "e", b: "e" });
    const e = out.indexOf("e");
    expect(new Set([out[e - 1], out[e + 1]])).toEqual(new Set(["a", "b"]));
  });

  it("puts the biggest group first and untouched players last, in join order", () => {
    const out = clusterOrder(ids, { j: "i", a: "i", b: "c" });
    expect(out.slice(0, 3).sort()).toEqual(["a", "i", "j"]);
    expect(out.slice(3, 5).sort()).toEqual(["b", "c"]);
    expect(out.slice(5)).toEqual(["d", "e", "f", "g", "h"]);
  });

  it("handles chains and loops", () => {
    const out = clusterOrder(ids, { a: "b", b: "c", c: "a", d: "a", e: "d" });
    expect(out.slice(0, 5).sort()).toEqual(["a", "b", "c", "d", "e"]);
    const at = (x: string) => out.indexOf(x);
    expect(Math.abs(at("e") - at("d"))).toBe(1);
  });

  it("is stable with no aims", () => {
    expect(clusterOrder(ids, {})).toEqual(ids);
  });
});

describe("snakeRows", () => {
  it("reverses every other row", () => {
    expect(snakeRows([1, 2, 3, 4, 5, 6, 7], 3)).toEqual([[1, 2, 3], [6, 5, 4], [7]]);
  });
});

describe("clusterOrder with groups of groups", () => {
  it("keeps every thrower within reach of a busy target", () => {
    // e is the big target; b and c each have throwers of their own.
    const aims = { a: "e", b: "e", c: "e", d: "e", f: "b", g: "b", h: "c", i: "c" };
    const out = clusterOrder(ids, aims);
    const at = (x: string) => out.indexOf(x);
    for (const [from, to] of Object.entries(aims)) expect(Math.abs(at(from) - at(to))).toBeLessThanOrEqual(3);
  });
});
