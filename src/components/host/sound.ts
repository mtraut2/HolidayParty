"use client";
import { useEffect, useRef } from "react";
import type { PublicState } from "@/lib/game/types";

// Small synthesized sound effects (WebAudio): no audio files, no licensing.

let ctx: AudioContext | null = null;
let enabled = true;

export function audio(): AudioContext | null {
  if (typeof window === "undefined" || !enabled) return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function noiseBuffer(a: AudioContext, seconds: number): AudioBuffer {
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * seconds), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

function noise(a: AudioContext, at: number, dur: number, filter: BiquadFilterType, freq: number, gain: number, freqEnd?: number) {
  const src = a.createBufferSource();
  src.buffer = noiseBuffer(a, dur);
  const f = a.createBiquadFilter();
  f.type = filter;
  f.frequency.setValueAtTime(freq, at);
  if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, at + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + Math.min(0.02, dur / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(f).connect(g).connect(a.destination);
  src.start(at);
  src.stop(at + dur + 0.05);
}

function tone(a: AudioContext, at: number, dur: number, freq: number, type: OscillatorType, gain: number, freqEnd?: number) {
  const o = a.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, at + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(a.destination);
  o.start(at);
  o.stop(at + dur + 0.05);
}

export type SoundName = "crunch" | "tick" | "whoosh" | "splat" | "cheer" | "fanfare" | "boo";

export function play(name: SoundName) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + 0.01;
  switch (name) {
    case "crunch":
      for (let i = 0; i < 3; i++) noise(a, t + i * 0.07, 0.06, "lowpass", 1400 - i * 200, 0.35);
      break;
    case "tick":
      tone(a, t, 0.05, 1200, "square", 0.08);
      break;
    case "whoosh":
      noise(a, t, 0.45, "bandpass", 300, 0.4, 2500);
      break;
    case "splat":
      noise(a, t, 0.25, "lowpass", 900, 0.6, 200);
      tone(a, t, 0.25, 160, "sine", 0.5, 50);
      break;
    case "cheer":
      for (let i = 0; i < 8; i++) noise(a, t + i * 0.09, 0.6, "bandpass", 900 + Math.random() * 1400, 0.12);
      [523, 659, 784, 1047].forEach((f, i) => tone(a, t + i * 0.1, 0.35, f, "triangle", 0.15));
      break;
    case "fanfare":
      [392, 523, 659, 784, 659, 784].forEach((f, i) => tone(a, t + i * 0.12, i === 5 ? 0.6 : 0.16, f, "triangle", 0.18));
      break;
    case "boo":
      tone(a, t, 0.5, 330, "sawtooth", 0.1, 220);
      tone(a, t + 0.45, 0.7, 260, "sawtooth", 0.1, 160);
      break;
  }
}

/** Ambient sounds driven by the host screen's state. */
export function useSound(state: PublicState | null, msLeft: number | null) {
  enabled = state?.settings.sound ?? true;
  const players = useRef<number | null>(null);
  const lastTick = useRef<number | null>(null);
  const phase = useRef<string | null>(null);

  // Browsers only allow audio after a user gesture.
  useEffect(() => {
    const unlock = () => audio();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  const count = state?.players.length ?? 0;
  useEffect(() => {
    if (players.current != null && count > players.current) play("crunch");
    players.current = count;
  }, [count]);

  useEffect(() => {
    if (msLeft == null || state?.pausedRemainingMs != null) return;
    const s = Math.ceil(msLeft / 1000);
    if (s <= 5 && s > 0 && s !== lastTick.current) play("tick");
    lastTick.current = s;
  }, [msLeft, state?.pausedRemainingMs]);

  useEffect(() => {
    if (!state) return;
    if (phase.current && phase.current !== state.phase) {
      if (state.phase === "reveal") play("cheer");
      if (state.phase === "game_over") play("fanfare");
    }
    phase.current = state.phase;
  }, [state]);
}
