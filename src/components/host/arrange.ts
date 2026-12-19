/**
 * Seating for the targeting phase, so throws are easy to follow.
 *
 * Each player who draws two or more snowballs (a "suspect") stands in the front row
 * with the players aiming at them crowded around and behind them, so every arc is a
 * short hop. The biggest crowd stands in the middle. Everyone else fills the gaps,
 * as close as possible to whoever they aim at.
 *
 * aims: thrower id -> target id. Returns rows from back to front; null is an empty spot.
 */
export function seatGrid(ids: string[], aims: Record<string, string>, perRow: number): (string | null)[][] {
  const cols = Math.max(1, perRow);
  const rows = Math.max(1, Math.ceil(ids.length / cols));
  const front = rows - 1;
  const index = new Map(ids.map((id, i) => [id, i]));
  const aim = new Map<string, string>();
  for (const [from, to] of Object.entries(aims)) if (index.has(from) && index.has(to) && from !== to) aim.set(from, to);

  const throwers = new Map<string, string[]>();
  for (const id of ids) {
    const to = aim.get(id);
    if (to) throwers.set(to, [...(throwers.get(to) ?? []), id]);
  }
  const suspects = ids
    .filter((id) => (throwers.get(id)?.length ?? 0) >= 2)
    .sort((a, b) => throwers.get(b)!.length - throwers.get(a)!.length || index.get(a)! - index.get(b)!);
  const isSuspect = new Set(suspects);

  // Each suspect's crowd: the suspect plus the throwers who aren't suspects themselves.
  const crowds = suspects.map((s) => [s, ...throwers.get(s)!.filter((t) => !isSuspect.has(t))]);
  // Give the biggest crowds a block of columns, as long as they fit side by side.
  const blocks: { members: string[]; width: number }[] = [];
  let used = 0;
  for (const members of crowds) {
    const width = Math.ceil(members.length / rows);
    if (used + width > cols) continue;
    blocks.push({ members, width });
    used += width;
  }
  // Biggest in the middle, then alternating right and left.
  const arranged: typeof blocks = [];
  blocks.forEach((b, i) => (i % 2 === 1 ? arranged.push(b) : arranged.unshift(b)));
  if (arranged.length % 2 === 0) arranged.reverse();

  const grid: (string | null)[][] = Array.from({ length: rows }, () => Array<string | null>(cols).fill(null));
  const where = new Map<string, { r: number; c: number }>();
  const put = (id: string, r: number, c: number) => {
    grid[r][c] = id;
    where.set(id, { r, c });
  };
  const free = () => grid.flatMap((row, r) => row.flatMap((v, c) => (v === null ? [{ r, c }] : [])));
  const near = (cells: { r: number; c: number }[], at: { r: number; c: number }) =>
    cells.sort((a, b) => Math.abs(a.c - at.c) + Math.abs(a.r - at.r) * 0.9 - (Math.abs(b.c - at.c) + Math.abs(b.r - at.r) * 0.9) || b.r - a.r)[0];

  // Where each block goes, left to right; then fill them biggest first.
  let start = Math.floor((cols - used) / 2);
  const placedBlocks = arranged.map((b) => {
    const at = { ...b, start };
    start += b.width;
    return at;
  });
  placedBlocks.sort((a, b) => b.members.length - a.members.length);
  for (const { members, width, start: from } of placedBlocks) {
    const [suspect, ...crowd] = members;
    // Stand on the side of the block facing whoever this suspect aims at.
    const target = where.get(aim.get(suspect) ?? "");
    const middle = from + Math.floor((width - 1) / 2);
    const c = target ? Math.min(from + width - 1, Math.max(from, target.c)) : middle;
    const home = { r: front, c };
    put(suspect, home.r, home.c);
    const cells: { r: number; c: number }[] = [];
    for (let r = 0; r < rows; r++) for (let c = from; c < from + width; c++) if (grid[r][c] === null) cells.push({ r, c });
    for (const id of crowd) {
      const cell = near(cells, home);
      cells.splice(cells.indexOf(cell), 1);
      put(id, cell.r, cell.c);
    }
  }

  // Everyone else: next to whoever they aim at (or whoever aims at them), else toward the middle.
  let rest = ids.filter((id) => !where.has(id));
  while (rest.length) {
    const linked = rest.find((id) => where.has(aim.get(id) ?? "") || (throwers.get(id) ?? []).some((t) => where.has(t)));
    const id = linked ?? rest[0];
    const anchor = where.get(aim.get(id) ?? "") ?? where.get((throwers.get(id) ?? []).find((t) => where.has(t)) ?? "");
    const cell = near(free(), anchor ?? { r: front, c: Math.floor((cols - 1) / 2) });
    put(id, cell.r, cell.c);
    rest = rest.filter((x) => x !== id);
  }
  return grid;
}
