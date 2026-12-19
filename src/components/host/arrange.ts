/**
 * Seating for the targeting phase: players stand next to whoever they aim at,
 * so throws become short, easy-to-follow arcs instead of a tangle across the screen.
 *
 * aims: thrower id -> target id (each player aims at most once).
 * Returns every id of `ids` exactly once.
 */
export function clusterOrder(ids: string[], aims: Record<string, string>): string[] {
  const index = new Map(ids.map((id, i) => [id, i]));
  const aim = new Map<string, string>();
  for (const [from, to] of Object.entries(aims)) if (index.has(from) && index.has(to) && from !== to) aim.set(from, to);

  // Who throws at whom, in join order.
  const throwers = new Map<string, string[]>();
  for (const id of ids) {
    const to = aim.get(id);
    if (to) throwers.set(to, [...(throwers.get(to) ?? []), id]);
  }

  // Connected groups (ignoring direction).
  const parent = new Map(ids.map((id) => [id, id]));
  const find = (x: string): string => {
    while (parent.get(x) !== x) {
      parent.set(x, parent.get(parent.get(x)!)!);
      x = parent.get(x)!;
    }
    return x;
  };
  for (const [from, to] of aim) parent.set(find(from), find(to));
  const groups = new Map<string, string[]>();
  for (const id of ids) groups.set(find(id), [...(groups.get(find(id)) ?? []), id]);

  // How many players stand behind each one (themselves included), so small groups sit closest.
  const sizeOf = new Map<string, number>();
  const size = (id: string, seen = new Set<string>()): number => {
    if (sizeOf.has(id)) return sizeOf.get(id)!;
    seen.add(id);
    const n = 1 + (throwers.get(id) ?? []).filter((k) => !seen.has(k)).reduce((t, k) => t + size(k, seen), 0);
    sizeOf.set(id, n);
    return n;
  };

  const placed = new Set<string>();
  // The players aiming at `id`, smallest groups closest, each standing right beside it
  // with their own throwers fanning further out.
  const kidsOf = (id: string) =>
    (throwers.get(id) ?? []).filter((k) => !placed.has(k)).sort((a, b) => size(a) - size(b) || index.get(a)! - index.get(b)!);
  const outward = (id: string, side: "left" | "right"): string[] => {
    placed.add(id);
    const groups = kidsOf(id).flatMap((k) => (placed.has(k) ? [] : [outward(k, side)]));
    return side === "left" ? [...groups.reverse().flat(), id] : [id, ...groups.flat()];
  };
  // A target in the middle, its throwers alternating left and right.
  const seat = (id: string): string[] => {
    placed.add(id);
    const left: string[][] = [];
    const right: string[][] = [];
    kidsOf(id).forEach((k, i) => {
      if (placed.has(k)) return;
      (i % 2 === 0 ? right : left).push(outward(k, i % 2 === 0 ? "right" : "left"));
    });
    return [...left.reverse().flat(), id, ...right.flat()];
  };

  const ordered = [...groups.values()].map((members) => {
    // Follow the aims until they loop or stop: everyone in the group leads there.
    let root = members.reduce((best, m) => ((throwers.get(m)?.length ?? 0) > (throwers.get(best)?.length ?? 0) ? m : best));
    const seen = new Set<string>();
    while (aim.has(root) && !seen.has(root)) {
      seen.add(root);
      root = aim.get(root)!;
    }
    const seq = seat(root);
    for (const m of members) if (!seq.includes(m)) seq.push(m); // safety net
    return seq;
  });

  // Biggest groups first; ties keep join order. Players with no aims go last.
  ordered.sort((a, b) => b.length - a.length || index.get(a[0])! - index.get(b[0])!);
  return ordered.flat();
}

/** Split into rows, reversing every other row so neighbours at a row's end stay close. */
export function snakeRows<T>(items: T[], perRow: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += perRow) rows.push(items.slice(i, i + perRow));
  return rows.map((r, i) => (i % 2 === 1 ? [...r].reverse() : r));
}
