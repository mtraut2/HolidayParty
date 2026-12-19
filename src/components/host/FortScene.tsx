"use client";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { PublicPlayer } from "@/lib/game/types";
import { Character, type CharacterMood } from "@/components/Character";
import { seatGrid } from "./arrange";

export type Slot = {
  mood?: CharacterMood;
  above?: ReactNode; // speech bubble, badge…
  below?: ReactNode; // snowball pile at the feet…
  overlay?: ReactNode; // flying snowballs, splats…
  dim?: boolean;
  className?: string; // per-character animation
  delayMs?: number; // stagger for that animation
  onClick?: () => void;
};

const GAP_X = 18;
const ROW_GAP = 14;
const ABOVE_H = 48;

function slotHeight(size: number) {
  return ABOVE_H + size * 1.2 + Math.max(14, size / 6.5) * 1.6 + 8;
}

function perRowFor(size: number, width: number) {
  return Math.max(1, Math.floor((width - 40 + GAP_X) / (size * 1.15 + GAP_X)));
}

/** Largest character size that fits `n` players into the box. */
export function fitSize(n: number, width: number, height: number): number {
  if (n === 0 || width <= 0 || height <= 0) return 120;
  for (let s = 190; s >= 48; s -= 2) {
    const perRow = perRowFor(s, width);
    const rows = Math.ceil(n / perRow);
    if (rows * slotHeight(s) + (rows - 1) * ROW_GAP <= height) return s;
  }
  return 48;
}

/** The inside of the snow fort: players standing in rows behind the front wall. */
export function FortScene({
  players,
  slot,
  children,
  popIn = false,
  reserveTop = 150,
  aims,
  seating,
}: {
  players: PublicPlayer[];
  slot?: (p: PublicPlayer) => Slot;
  children?: ReactNode;
  popIn?: boolean;
  reserveTop?: number; // room for the banner
  aims?: Record<string, string> | null; // thrower id -> target id: drawn as arcs
  seating?: Record<string, string> | null; // when set, players move next to whoever they aim at
}) {
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [dims, setDims] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) =>
      setDims({ w: e.contentRect.width, h: e.contentRect.height }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const size = fitSize(players.length, dims.w, dims.h - reserveTop);
  const labelSize = Math.max(14, size / 6.5);

  // Seating follows the aims, but at most every 1.5s so the screen doesn't jitter.
  const nodes = useRef(new Map<string, HTMLElement>());
  const before = useRef(new Map<string, DOMRect>());
  const [seatAims, setSeatAims] = useState<Record<string, string> | null>(null);
  const latest = useRef(seating);
  latest.current = seating;
  const seatingKey = seating ? JSON.stringify(seating) : "";
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!seating) {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      setSeatAims(null);
      return;
    }
    if (timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      // Remember where everyone stands now, so they can glide to their new spots.
      before.current = new Map(
        [...nodes.current].map(([id, el]) => [id, el.getBoundingClientRect()]),
      );
      const next = latest.current;
      setSeatAims(next && Object.keys(next).length > 0 ? next : null);
    }, 1500);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seatingKey]);
  useEffect(
    () => () => void (timer.current && clearTimeout(timer.current)),
    [],
  );

  const ids = players.map((p) => p.id);
  const byId = new Map(players.map((p) => [p.id, p]));
  const perRow = perRowFor(size, dims.w);
  // Suspects in the front row with their throwers crowded around them; null keeps a spot empty.
  const seats: (string | null)[] = seatAims && dims.w > 0 ? seatGrid(ids, seatAims, perRow).flat() : ids;
  const orderKey = seats.map((id) => id ?? "_").join(",");
  const rowWidth = (seatAims ? perRow : Math.min(players.length, perRow)) * (size * 1.15 + GAP_X) - GAP_X + 1;

  // Glide from the old spots to the new ones.
  const lastKey = useRef(orderKey);
  useLayoutEffect(() => {
    if (lastKey.current === orderKey) return;
    lastKey.current = orderKey;
    const old = before.current;
    before.current = new Map();
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    for (const [id, el] of nodes.current) {
      const was = old.get(id);
      if (!was) continue;
      const now = el.getBoundingClientRect();
      const dx = was.left - now.left;
      const dy = was.top - now.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      el.style.transition = "none";
      el.style.transform = `translate(${dx}px, ${dy}px)`;
      void el.offsetWidth;
      el.style.transition =
        "transform 900ms cubic-bezier(0.45, 0.05, 0.25, 1), opacity 500ms";
      el.style.transform = "";
    }
  }, [orderKey]);

  return (
    <div ref={root} className="relative flex h-full w-full flex-col">
      <FortBackdrop />
      <div ref={box} className="relative z-10 min-h-0 flex-1 px-5 pb-[6.5vh]">
        <div
          className="absolute bottom-[6.5vh] left-1/2 flex max-w-[calc(100%-2.5rem)] -translate-x-1/2 flex-wrap content-end items-end justify-center"
          style={{ columnGap: GAP_X, rowGap: ROW_GAP, width: rowWidth }}
        >
          {seats.map((id, n) => {
            if (id === null) return <div key={`gap-${n}`} aria-hidden style={{ width: size * 1.15, height: slotHeight(size) }} />;
            const p = byId.get(id)!;
            const i = ids.indexOf(id);
            const s = slot?.(p) ?? {};
            const Tag = s.onClick ? "button" : "div";
            return (
              <Tag
                key={p.id}
                ref={(el: HTMLElement | null) => {
                  if (el) nodes.current.set(p.id, el);
                  else nodes.current.delete(p.id);
                }}
                onClick={s.onClick}
                className={`relative flex flex-col items-center transition-opacity duration-500 ${s.dim ? "opacity-40 grayscale" : ""} ${
                  popIn ? "anim-pop-in" : ""
                }`}
                style={{
                  width: size * 1.15,
                  animationDelay: popIn ? `${(i % 10) * 40}ms` : undefined,
                }}
              >
                <div
                  className="flex w-full items-end justify-center"
                  style={{ height: ABOVE_H }}
                >
                  {s.above}
                </div>
                <div
                  data-pid={p.id}
                  className={`relative ${s.className ?? ""}`}
                  style={
                    s.delayMs ? { animationDelay: `${s.delayMs}ms` } : undefined
                  }
                >
                  <Character
                    id={p.id}
                    hat={p.hat}
                    scarf={p.scarf}
                    size={size}
                    mood={s.mood}
                  />
                  {s.below && (
                    <div className="absolute -right-3 bottom-1 z-10 flex w-[55%] justify-center">
                      {s.below}
                    </div>
                  )}
                  {s.overlay}
                </div>
                <span
                  className={`-mt-1 max-w-full truncate rounded-full px-3 py-0.5 text-center font-bold shadow ${
                    p.online ? "bg-white text-ink" : "bg-white/60 text-ink/50"
                  }`}
                  style={{ fontSize: labelSize }}
                  title={p.online ? p.name : `${p.name} (offline)`}
                >
                  {p.name}
                  {!p.online && " 💤"}
                </span>
              </Tag>
            );
          })}
        </div>
      </div>
      {aims && (
        <AimArcs
          root={root}
          aims={aims}
          players={players}
          size={size}
          dims={dims}
          orderKey={orderKey}
        />
      )}
      <FortWall />
      {children}
    </div>
  );
}

type Arc = {
  id: string;
  d: string;
  color: string;
  end: { x: number; y: number };
};

/** Curved arcs from each thrower to their target, in the thrower's hat color. */
function AimArcs({
  root,
  aims,
  players,
  size,
  dims,
  orderKey,
}: {
  root: React.RefObject<HTMLDivElement | null>;
  aims: Record<string, string>;
  players: PublicPlayer[];
  size: number;
  dims: { w: number; h: number };
  orderKey: string;
}) {
  const [arcs, setArcs] = useState<Arc[]>([]);
  const key = JSON.stringify(aims);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => {
      const base = el.getBoundingClientRect();
      const at = (id: string) => {
        const node = el.querySelector<HTMLElement>(`[data-pid="${id}"]`);
        if (!node) return null;
        const r = node.getBoundingClientRect();
        return {
          x: r.left - base.left + r.width / 2,
          top: r.top - base.top,
          h: r.height,
        };
      };
      const colors = new Map(players.map((p) => [p.id, p.hat]));
      const next: Arc[] = [];
      for (const [from, to] of Object.entries(aims)) {
        const a = at(from);
        const b = at(to);
        if (!a || !b) continue;
        const x1 = a.x;
        const y1 = a.top + a.h * 0.12;
        const x2 = b.x;
        const y2 = b.top + b.h * 0.12;
        const lift = Math.min(220, Math.hypot(x2 - x1, y2 - y1) * 0.35 + 40);
        let cx = (x1 + x2) / 2;
        let cy = Math.min(y1, y2) - lift;
        // A throw from the row behind would drop straight through faces: swing it out to the side.
        if (Math.abs(x2 - x1) < Math.abs(y2 - y1) * 0.8) {
          const side = x1 !== x2 ? Math.sign(x1 - x2) : from.charCodeAt(0) % 2 ? 1 : -1;
          cx = (x1 + x2) / 2 + side * size * 0.85;
          cy = Math.min(y1, y2) - 30;
        }
        next.push({
          id: from,
          d: `M${x1} ${y1} Q${cx} ${cy} ${x2} ${y2}`,
          color: colors.get(from) ?? "#17324d",
          end: { x: x2, y: y2 },
        });
      }
      setArcs(next);
    };
    // Characters may be gliding to new spots: follow them for a moment.
    let frame = 0;
    const until = performance.now() + 1100;
    const tick = () => {
      measure();
      if (performance.now() < until) frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, size, dims.w, dims.h, players.length, orderKey]);

  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute inset-0 z-[15] h-full w-full overflow-visible"
    >
      {arcs.map((a) => (
        <g key={a.id} className="anim-fade-up">
          <path
            d={a.d}
            fill="none"
            stroke="#ffffff"
            strokeWidth={9}
            strokeLinecap="round"
            opacity={0.85}
          />
          <path
            d={a.d}
            fill="none"
            stroke={a.color}
            strokeWidth={5}
            strokeLinecap="round"
            strokeDasharray="2 12"
            className="aim-dash"
          />
          <circle
            cx={a.end.x}
            cy={a.end.y}
            r={9}
            fill="#ffffff"
            stroke={a.color}
            strokeWidth={3}
          />
        </g>
      ))}
    </svg>
  );
}

function FortBackdrop() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {/* sun */}
      <div className="absolute right-[12%] top-[6%] h-28 w-28 rounded-full bg-[#fff6d6] opacity-80 blur-[2px] shadow-[0_0_80px_30px_#fff3c4]" />
      {/* far hills with pines */}
      <svg
        className="absolute bottom-[30%] left-0 h-[32%] w-full"
        viewBox="0 0 1000 200"
        preserveAspectRatio="none"
      >
        <path
          d="M0 140 C120 60 220 90 320 110 C420 40 560 50 650 110 C760 70 880 60 1000 120 L1000 200 L0 200 Z"
          fill="#e3f2fc"
        />
        {[60, 140, 380, 450, 700, 760, 900].map((x, i) => (
          <path
            key={x}
            d={`M${x} ${150 - (i % 3) * 10} l12 -34 l12 34 z`}
            fill="#9cc9b8"
            opacity="0.7"
          />
        ))}
        <path
          d="M0 170 C150 120 300 150 450 160 C600 110 780 130 1000 160 L1000 200 L0 200 Z"
          fill="#f4faff"
        />
      </svg>
      {/* back wall of the fort, made of packed snow blocks */}
      <div className="absolute inset-x-0 bottom-0 h-[32%] bg-gradient-to-b from-[#eef6fc] to-white" />
      <svg
        className="absolute bottom-[31.5%] left-0 h-[7%] w-full"
        viewBox="0 0 1000 50"
        preserveAspectRatio="none"
      >
        {Array.from({ length: 10 }, (_, i) => (
          <rect
            key={i}
            x={i * 100 + 8}
            y="4"
            width="64"
            height="50"
            rx="10"
            fill="#ffffff"
            stroke="#d9e8f3"
            strokeWidth="2"
          />
        ))}
      </svg>
      <svg
        className="absolute bottom-[14%] left-0 h-[18%] w-full opacity-60"
        viewBox="0 0 1000 100"
        preserveAspectRatio="none"
      >
        {Array.from({ length: 3 }, (_, row) =>
          Array.from({ length: 9 }, (_, i) => (
            <rect
              key={`${row}-${i}`}
              x={i * 115 + (row % 2) * 57 - 20}
              y={row * 33 + 2}
              width="108"
              height="29"
              rx="8"
              fill="none"
              stroke="#dcebf6"
              strokeWidth="2"
            />
          )),
        )}
      </svg>
    </div>
  );
}

function FortWall() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[8vh]"
    >
      <svg
        className="h-full w-full"
        viewBox="0 0 1000 80"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#e4f0f8" />
          </linearGradient>
        </defs>
        <path
          d="M0 80 L0 18 C40 8 80 12 120 16 C170 4 220 8 270 14 C330 4 390 10 440 16 C500 6 560 8 610 14 C670 4 730 10 790 16 C850 6 920 8 1000 18 L1000 80 Z"
          fill="url(#wall)"
        />
        <path
          d="M0 46 L1000 46 M100 18 L100 46 M260 16 L260 46 M420 16 L420 46 M580 16 L580 46 M740 16 L740 46 M900 18 L900 46 M180 46 L180 80 M340 46 L340 80 M500 46 L500 80 M660 46 L660 80 M820 46 L820 80"
          stroke="#d3e4f0"
          strokeWidth="3"
        />
      </svg>
    </div>
  );
}
