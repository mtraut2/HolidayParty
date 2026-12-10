"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { MyState, PublicState } from "@/lib/game/types";
import { ApiError, api } from "./api";
import { subscribeRoom } from "./realtime";

/** Keeps the newest state (by version) and tracks the server clock offset. */
function useStateStore() {
  const [state, setState] = useState<PublicState | null>(null);
  const offsetRef = useRef(0);
  const [offset, setOffset] = useState(0);
  const apply = useCallback((next: PublicState, fromHttp: boolean) => {
    if (fromHttp) {
      offsetRef.current = next.serverNow - Date.now();
      setOffset(offsetRef.current);
    }
    setState((prev) => {
      if (prev && prev.roomId === next.roomId && next.version < prev.version) return prev;
      if (prev && prev.version === next.version && prev.phaseSeq === next.phaseSeq && !fromHttp) return prev;
      return next;
    });
  }, []);
  return { state, apply, offset };
}

function useRealtime(roomId: string | undefined, apply: (s: PublicState, http: boolean) => void) {
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (!roomId) return;
    return subscribeRoom(roomId, (s) => apply(s, false), setConnected);
  }, [roomId, apply]);
  return connected;
}

/**
 * Host screen sync. The host screen "ticks" the server every 1.5s: this is what
 * advances timed phases (and lets dev bots act). Each tick returns fresh state.
 */
export function useHostSync(code: string, enabled: boolean) {
  const { state, apply, offset } = useStateStore();
  const [error, setError] = useState<string | null>(null);
  useRealtime(state?.roomId, apply);

  useEffect(() => {
    if (!enabled) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      try {
        apply(await api.tick(code), true);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Connection problem");
      }
      if (!stop) timer = setTimeout(loop, 1500);
    };
    void loop();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [code, enabled, apply]);

  return { state, offset, error, apply };
}

/**
 * Player phone sync: Realtime pushes the public state; /me (which also acts as
 * a heartbeat) is polled for the private part and refetched on phase changes.
 */
export function usePlayerSync(code: string, token: string | null) {
  const { state, apply, offset } = useStateStore();
  const [me, setMe] = useState<MyState | null>(null);
  const [error, setError] = useState<{ message: string; status: number } | null>(null);
  const connected = useRealtime(state?.roomId, apply);
  const inflight = useRef(false);

  const refresh = useCallback(async () => {
    if (!token || inflight.current) return;
    inflight.current = true;
    try {
      const res = await api.me(code, token);
      apply(res.state, true);
      setMe(res.me);
      setError(null);
    } catch (e) {
      if (e instanceof ApiError) setError({ message: e.message, status: e.status });
      else setError({ message: "Reconnecting…", status: 0 });
    } finally {
      inflight.current = false;
    }
  }, [code, token, apply]);

  // Poll: fast without Realtime, slower (a heartbeat) with it.
  useEffect(() => {
    if (!token) return;
    void refresh();
    const id = setInterval(() => void refresh(), connected ? 6000 : 2500);
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
    };
  }, [token, refresh, connected]);

  // Refetch private state whenever the phase changes or the public state moves on.
  const seq = state?.phaseSeq;
  const version = state?.version;
  useEffect(() => {
    if (seq != null) void refresh();
  }, [seq, refresh]);
  useEffect(() => {
    if (version != null && state?.phase === "lobby") void refresh();
  }, [version, refresh, state?.phase]);

  // Backup ticker: if the host screen is gone, phones push the timer along.
  useEffect(() => {
    if (!state?.phaseEndsAt) return;
    const wait = state.phaseEndsAt - (Date.now() + offset) + 1500 + Math.random() * 1500;
    const id = setTimeout(() => {
      api.tick(code).then((s) => apply(s, true)).catch(() => {});
    }, Math.max(500, wait));
    return () => clearTimeout(id);
  }, [state?.phaseEndsAt, state?.phaseSeq, offset, code, apply]);

  return { state, me, offset, error, refresh, connected };
}

/** Seconds left on the current phase, counted down locally to the server's deadline. */
export function useCountdown(state: PublicState | null, offset: number): { msLeft: number | null; fraction: number | null } {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  if (!state) return { msLeft: null, fraction: null };
  if (state.pausedRemainingMs != null) return { msLeft: state.pausedRemainingMs, fraction: null };
  if (!state.phaseEndsAt) return { msLeft: null, fraction: null };
  const msLeft = Math.max(0, state.phaseEndsAt - (now + offset));
  return { msLeft, fraction: null };
}
