"use client";
import { useEffect, useRef } from "react";

/**
 * Falling snow on a canvas. `speed` scales fall speed (1 = calm). With
 * prefers-reduced-motion, it draws a light, still dusting instead.
 */
export function Snowfall({ speed = 1, density = 90 }: { speed?: number; density?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const speedRef = useRef(speed);
  speedRef.current = speed;

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const g = el.getContext("2d");
    if (!g) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    const flakes = Array.from({ length: density }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1.2 + Math.random() * 3.2,
      v: 0.25 + Math.random() * 0.6,
      drift: Math.random() * Math.PI * 2,
    }));
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = el.clientWidth;
      h = el.clientHeight;
      el.width = w * dpr;
      el.height = h * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const draw = () => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = "rgba(255,255,255,0.9)";
      for (const f of flakes) {
        g.beginPath();
        g.arc(f.x * w, f.y * h, f.r, 0, Math.PI * 2);
        g.fill();
      }
    };

    if (reduce) {
      draw();
      return () => window.removeEventListener("resize", resize);
    }

    let raf = 0;
    let last = performance.now();
    const step = (t: number) => {
      const dt = Math.min(50, t - last) / 16.67;
      last = t;
      const s = speedRef.current;
      for (const f of flakes) {
        f.drift += 0.01 * dt;
        f.y += (f.v * s * dt * (0.6 + f.r / 4)) / 300;
        f.x += (Math.sin(f.drift) * 0.25 * dt) / Math.max(1, w);
        if (f.y > 1.02) {
          f.y = -0.02;
          f.x = Math.random();
        }
      }
      draw();
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [density]);

  return <canvas ref={canvas} aria-hidden className="pointer-events-none absolute inset-0 z-[5] h-full w-full" />;
}
