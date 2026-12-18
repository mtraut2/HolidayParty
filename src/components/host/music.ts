"use client";
import { useEffect, useSyncExternalStore } from "react";
import type { Phase, PublicState } from "@/lib/game/types";
import { audio } from "./sound";

// Original background music, synthesized live with WebAudio: a cozy music-box
// waltz in F major (no audio files, no licensing). 16 bars of 3/4, looped.

const BPM = 132;
export const BEAT = 60 / BPM;
const BEATS_PER_BAR = 3;

const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);

// One chord per bar: [bass note, chord tones].
const F: [number, number[]] = [41, [65, 69, 72]];
const Dm: [number, number[]] = [38, [62, 65, 69]];
const Bb: [number, number[]] = [46, [62, 65, 70]];
const C: [number, number[]] = [36, [64, 67, 72]];
const Am: [number, number[]] = [45, [64, 69, 72]];
const C7: [number, number[]] = [36, [64, 67, 70]];
const CHORDS = [F, Dm, Bb, C, F, Am, Bb, C7, Dm, Bb, F, C, Bb, C7, F, F];

// Melody per bar: [beat, note, length in beats].
const MELODY: [number, number, number][][] = [
  [[0, 69, 1], [1, 72, 1], [2, 77, 1]],
  [[0, 76, 2], [2, 74, 1]],
  [[0, 74, 1], [1, 72, 1], [2, 70, 1]],
  [[0, 72, 3]],
  [[0, 69, 1], [1, 72, 1], [2, 77, 1]],
  [[0, 76, 2], [2, 72, 1]],
  [[0, 74, 1], [1, 77, 1], [2, 74, 1]],
  [[0, 72, 1], [1, 70, 1], [2, 67, 1]],
  [[0, 69, 2], [2, 74, 1]],
  [[0, 77, 2], [2, 74, 1]],
  [[0, 72, 1], [1, 69, 1], [2, 72, 1]],
  [[0, 67, 3]],
  [[0, 70, 1], [1, 74, 1], [2, 77, 1]],
  [[0, 76, 1], [1, 79, 1], [2, 76, 1]],
  [[0, 77, 3]],
  [],
];

export const TOTAL_BEATS = CHORDS.length * BEATS_PER_BAR;

/** How loud the music is in each phase (quieter while people talk or type). */
const LEVEL: Partial<Record<Phase, number>> = {
  lobby: 0.5,
  round_results: 0.45,
  game_over: 0.5,
  splat: 0.08,
};
const PLAY_LEVEL = 0.22;

let master: GainNode | null = null;
let bellBuffer: AudioBuffer | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let nextTime = 0;
let beat = 0;

function voice(a: AudioContext, out: AudioNode, at: number, freq: number, dur: number, type: OscillatorType, gain: number) {
  const o = a.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + dur + 0.05);
}

/** Music-box note: a bell-like tone with a soft overtone. */
function musicBox(a: AudioContext, out: AudioNode, at: number, note: number, beats: number) {
  const dur = Math.max(0.9, beats * BEAT * 1.4);
  voice(a, out, at, midi(note), dur, "sine", 0.22);
  voice(a, out, at, midi(note) * 2, dur * 0.5, "sine", 0.05);
  voice(a, out, at, midi(note) * 3.01, dur * 0.25, "sine", 0.02);
}

function bell(a: AudioContext, out: AudioNode, at: number, gain: number) {
  if (!bellBuffer) {
    bellBuffer = a.createBuffer(1, Math.ceil(a.sampleRate * 0.12), a.sampleRate);
    const d = bellBuffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  }
  const src = a.createBufferSource();
  src.buffer = bellBuffer;
  const f = a.createBiquadFilter();
  f.type = "highpass";
  f.frequency.value = 7000;
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(out);
  src.start(at);
}

export function scheduleBeat(a: AudioContext, out: AudioNode, at: number, b: number) {
  const bar = Math.floor(b / BEATS_PER_BAR);
  const inBar = b % BEATS_PER_BAR;
  const [bass, chord] = CHORDS[bar];
  if (inBar === 0) {
    voice(a, out, at, midi(bass), BEAT * 2.6, "triangle", 0.18);
  } else {
    // Soft "pah-pah" chord on beats 2 and 3.
    for (const n of chord) voice(a, out, at, midi(n - 12), BEAT * 0.8, "triangle", 0.035);
  }
  for (const [start, note, len] of MELODY[bar]) if (start === inBar) musicBox(a, out, at, note, len);
  bell(a, out, at, inBar === 0 ? 0.05 : 0.025);
  if (inBar === 2) bell(a, out, at + BEAT / 2, 0.02);
}

function start(level: number) {
  const a = audio();
  if (!a) return;
  if (!master) {
    master = a.createGain();
    master.gain.value = 0.0001;
    master.connect(a.destination);
  }
  master.gain.setTargetAtTime(level, a.currentTime, 0.6);
  if (timer) return;
  nextTime = a.currentTime + 0.1;
  timer = setInterval(() => {
    const ctx = audio();
    if (!ctx || !master) return;
    // Look ahead 0.4s so notes stay on time even if the page is busy.
    if (nextTime < ctx.currentTime) nextTime = ctx.currentTime + 0.05;
    while (nextTime < ctx.currentTime + 0.4) {
      scheduleBeat(ctx, master, nextTime, beat);
      beat = (beat + 1) % TOTAL_BEATS;
      nextTime += BEAT;
    }
  }, 100);
}

function stop() {
  const a = audio();
  if (master && a) master.gain.setTargetAtTime(0.0001, a.currentTime, 0.3);
  if (timer) clearInterval(timer);
  timer = null;
}

// ---- on/off preference for this host screen (kept in localStorage)

const KEY = "snowball-music";
const listeners = new Set<() => void>();

function musicOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function toggleMusic() {
  try {
    localStorage.setItem(KEY, musicOn() ? "off" : "on");
  } catch {}
  listeners.forEach((l) => l());
}

export function useMusicOn(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    musicOn,
    () => true,
  );
}

/** Plays the background music on the host screen, softer during gameplay. */
export function useMusic(state: PublicState | null) {
  const on = useMusicOn();
  const soundOn = state?.settings.sound ?? true;
  const phase = state?.phase;
  const level = phase ? (LEVEL[phase] ?? PLAY_LEVEL) : 0;

  useEffect(() => {
    if (!on || !soundOn || !phase) {
      stop();
      return;
    }
    start(level);
    // Browsers only start audio after a tap or key press.
    const unlock = () => start(level);
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, [on, soundOn, phase, level]);

  useEffect(() => () => stop(), []);
}
