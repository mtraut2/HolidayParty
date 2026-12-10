"use client";

export function formatMs(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : String(s);
}

export function Timer({
  msLeft,
  paused,
  size = "md",
}: {
  msLeft: number | null;
  paused?: boolean;
  size?: "md" | "lg";
}) {
  if (msLeft == null) return null;
  const low = msLeft <= 10_000 && !paused;
  const dims = size === "lg" ? "h-28 min-w-28 text-6xl" : "h-14 min-w-14 text-2xl";
  return (
    <div
      className={`flex items-center justify-center rounded-full px-4 font-bold tabular-nums shadow-[0_5px_0_rgba(0,0,0,0.15)] ${dims} ${
        paused ? "bg-ink text-white" : low ? "anim-pulse bg-berry text-white" : "bg-white text-ink"
      }`}
      aria-live="off"
      aria-label={paused ? "Paused" : `${Math.ceil(msLeft / 1000)} seconds left`}
    >
      {paused ? "⏸" : formatMs(msLeft)}
    </div>
  );
}
