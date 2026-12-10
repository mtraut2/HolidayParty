"use client";
import type { ReactNode } from "react";
import type { PublicPlayer } from "@/lib/game/types";
import { Character, type CharacterMood } from "@/components/Character";

export type Slot = {
  mood?: CharacterMood;
  above?: ReactNode; // speech bubble, badge…
  below?: ReactNode; // snowball pile…
  overlay?: ReactNode; // flying snowballs, splats…
  dim?: boolean;
  className?: string; // per-character animation
  onClick?: () => void;
};

export function characterSize(count: number): number {
  if (count <= 6) return 150;
  if (count <= 10) return 125;
  if (count <= 16) return 105;
  if (count <= 24) return 88;
  return 78;
}

/** The inside of the snow fort: players standing in rows behind the front wall. */
export function FortScene({
  players,
  slot,
  children,
  popIn = false,
}: {
  players: PublicPlayer[];
  slot?: (p: PublicPlayer) => Slot;
  children?: ReactNode;
  popIn?: boolean;
}) {
  const size = characterSize(players.length);
  return (
    <div className="relative flex h-full w-full flex-col">
      <FortBackdrop />
      <div className="relative z-10 flex flex-1 flex-wrap content-end items-end justify-center gap-x-4 gap-y-1 px-10 pb-[7vh]">
        {players.map((p, i) => {
          const s = slot?.(p) ?? {};
          const Tag = s.onClick ? "button" : "div";
          return (
            <Tag
              key={p.id}
              onClick={s.onClick}
              className={`relative flex flex-col items-center ${s.dim ? "opacity-40 grayscale" : ""} ${popIn ? "anim-pop-in" : ""}`}
              style={{ width: size * 1.15, animationDelay: popIn ? `${(i % 10) * 40}ms` : undefined }}
            >
              <div className="flex min-h-[2.5rem] w-full items-end justify-center">{s.above}</div>
              <div className={`relative ${s.className ?? ""}`}>
                <Character id={p.id} hat={p.hat} scarf={p.scarf} size={size} mood={s.mood} />
                {s.overlay}
              </div>
              <div className="relative -mt-2 flex w-full flex-col items-center">
                {s.below}
                <span
                  className={`max-w-full truncate rounded-full px-3 py-0.5 text-center font-bold shadow ${
                    p.online ? "bg-white text-ink" : "bg-white/60 text-ink/50"
                  }`}
                  style={{ fontSize: Math.max(14, size / 6.5) }}
                  title={p.online ? p.name : `${p.name} (offline)`}
                >
                  {p.name}
                  {!p.online && " 💤"}
                </span>
              </div>
            </Tag>
          );
        })}
      </div>
      <FortWall />
      {children}
    </div>
  );
}

function FortBackdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {/* far hills */}
      <svg className="absolute bottom-[18%] left-0 h-[30%] w-full" viewBox="0 0 1000 200" preserveAspectRatio="none">
        <path d="M0 140 C120 60 220 90 320 110 C420 40 560 50 650 110 C760 70 880 60 1000 120 L1000 200 L0 200 Z" fill="#e8f5fd" />
        <path d="M0 170 C150 120 300 150 450 160 C600 110 780 130 1000 160 L1000 200 L0 200 Z" fill="#f6fbff" />
      </svg>
      {/* back wall of the fort */}
      <div className="absolute inset-x-0 bottom-0 h-[38%] bg-gradient-to-b from-[#f2f8fc] to-white" />
      <svg className="absolute bottom-[34%] left-0 h-[8%] w-full" viewBox="0 0 1000 60" preserveAspectRatio="none">
        <path
          d="M0 60 L0 20 L60 20 L60 0 L120 0 L120 20 L200 20 L200 0 L260 0 L260 20 L340 20 L340 0 L400 0 L400 20 L480 20 L480 0 L540 0 L540 20 L620 20 L620 0 L680 0 L680 20 L760 20 L760 0 L820 0 L820 20 L900 20 L900 0 L960 0 L960 20 L1000 20 L1000 60 Z"
          fill="#ffffff"
          stroke="#dbeaf5"
          strokeWidth="2"
        />
      </svg>
    </div>
  );
}

function FortWall() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[9vh]">
      <svg className="h-full w-full" viewBox="0 0 1000 80" preserveAspectRatio="none">
        <path d="M0 80 L0 22 C40 10 80 14 120 20 C170 6 220 10 270 18 C330 6 390 12 440 20 C500 8 560 10 610 18 C670 6 730 12 790 20 C850 8 920 10 1000 22 L1000 80 Z" fill="#ffffff" />
        <path d="M0 48 L1000 48 M0 66 L1000 66 M100 22 L100 48 M260 20 L260 48 M420 20 L420 48 M580 20 L580 48 M740 20 L740 48 M900 22 L900 48 M180 48 L180 66 M340 48 L340 66 M500 48 L500 66 M660 48 L660 66 M820 48 L820 66" stroke="#dbeaf5" strokeWidth="3" />
      </svg>
    </div>
  );
}
