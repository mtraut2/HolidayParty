"use client";
import Link from "next/link";
import QRCode from "qrcode";
import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/client/api";
import { storage } from "@/lib/client/storage";
import { useCountdown, useHostSync } from "@/lib/client/sync";
import { PHASE_LABELS, type PublicState } from "@/lib/game/types";
import { MIN_PLAYERS } from "@/lib/game/rules";
import { Snowfall } from "@/components/Snowfall";
import { Timer } from "@/components/Timer";
import { Lobby } from "./Lobby";
import { PhaseStage } from "./PhaseStage";
import { Toolbar } from "./Toolbar";
import { useMusic } from "./music";
import { useSound } from "./sound";

export type HostActions = {
  run: (action: string, extra?: Record<string, unknown>) => Promise<void>;
  busy: boolean;
};

export function HostApp({ code, dev }: { code: string; dev: boolean }) {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    const t = storage.hostToken(code);
    setToken(t);
    if (!t) return setChecked(true);
    api
      .host(code, t, { action: "check" })
      .then(() => setChecked(true))
      .catch((e) => {
        if (e instanceof ApiError && e.status === 403) {
          storage.setHostToken(code, null);
          setToken(null);
        }
        setChecked(true);
      });
  }, [code]);

  if (token === undefined || !checked) return <Center>Loading the Fort…</Center>;
  if (!token) return <PinGate code={code} onUnlocked={setToken} />;
  return <HostGame code={code} token={token} dev={dev} />;
}

function Center({ children }: { children: React.ReactNode }) {
  return <main className="flex min-h-dvh items-center justify-center p-6 text-2xl font-semibold">{children}</main>;
}

function PinGate({ code, onUnlocked }: { code: string; onUnlocked: (t: string) => void }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <form
        className="snow-card flex w-full max-w-sm flex-col gap-4 p-8 text-center"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const res = await api.claim(code, pin);
            storage.setHostToken(code, res.hostToken);
            storage.setHostPin(code, pin);
            onUnlocked(res.hostToken);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Couldn't unlock.");
          }
        }}
      >
        <h1 className="text-3xl font-bold">Host controls for {code}</h1>
        <p>Enter the 6-digit host PIN shown on the original host screen.</p>
        <input
          className="field text-center text-3xl tracking-[0.3em]"
          inputMode="numeric"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
          autoFocus
        />
        {error && <p className="font-semibold text-berry">{error}</p>}
        <button className="btn btn-primary text-xl" disabled={pin.length !== 6}>
          Unlock
        </button>
        <Link href="/host" className="text-sm underline">
          Create a new room instead
        </Link>
      </form>
    </main>
  );
}

function HostGame({ code, token, dev }: { code: string; token: string; dev: boolean }) {
  const { state, offset, error, apply } = useHostSync(code, true);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const run = useCallback(
    async (action: string, extra: Record<string, unknown> = {}) => {
      setBusy(true);
      setActionError(null);
      try {
        apply(await api.host(code, token, { action, ...extra }), true);
      } catch (e) {
        setActionError(e instanceof Error ? e.message : "That didn't work.");
      } finally {
        setBusy(false);
      }
    },
    [code, token, apply],
  );

  const countdown = useCountdown(state, offset);
  useSound(state, countdown.msLeft);
  useMusic(state);

  if (!state) return <Center>{error ?? "Loading the Fort…"}</Center>;
  const actions: HostActions = { run, busy };
  // Snow falls faster as the timer runs low.
  const ms = countdown.msLeft;
  const snowSpeed = ms != null && state.pausedRemainingMs == null && ms < 15_000 ? 1 + ((15_000 - ms) / 15_000) * 3.5 : 1;

  return (
    <main className="relative flex h-dvh flex-col overflow-hidden">
      <Snowfall speed={snowSpeed} />
      <TopBar state={state} msLeft={countdown.msLeft} />
      <div className="relative min-h-0 flex-1">
        {state.phase === "lobby" ? (
          <Lobby state={state} actions={actions} dev={dev} />
        ) : (
          <PhaseStage state={state} actions={actions} offset={offset} msLeft={countdown.msLeft} />
        )}
      </div>
      {(actionError || error) && (
        <div className="absolute bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-6 py-2 font-semibold text-white">
          {actionError ?? error}
        </div>
      )}
      <Toolbar state={state} actions={actions} canStart={state.players.length >= MIN_PLAYERS} />
    </main>
  );
}

/** Small QR code so players who lost the game on their phone can rejoin mid-game. */
function RejoinCard({ code }: { code: string }) {
  const [qr, setQr] = useState<string | null>(null);
  const [host, setHost] = useState("");
  useEffect(() => {
    const url = `${window.location.origin}/play/${code}`;
    setHost(window.location.host);
    QRCode.toDataURL(url, { margin: 1, width: 200, color: { dark: "#17324d", light: "#ffffff" } })
      .then(setQr)
      .catch(() => setQr(null));
  }, [code]);
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-white/90 p-2 pr-4 shadow">
      {qr && <img src={qr} alt={`QR code to rejoin room ${code}`} className="h-24 w-24 rounded-lg" />}
      <div className="leading-tight">
        <div className="text-xs font-semibold uppercase tracking-widest text-ink/60">Lost connection? Scan to rejoin</div>
        <div className="text-3xl font-bold tracking-[0.15em] text-berry">{code}</div>
        {host && <div className="text-xs font-semibold text-ink/60">{host}</div>}
      </div>
    </div>
  );
}

function TopBar({ state, msLeft }: { state: PublicState; msLeft: number | null }) {
  if (state.phase === "lobby") return null;
  const paused = state.pausedRemainingMs != null;
  return (
    <header className="z-20 flex items-center gap-6 px-8 pt-5">
      <RejoinCard code={state.code} />
      {state.phase !== "game_over" && (
        <div className="flex flex-col">
          <span className="text-lg font-semibold uppercase tracking-widest text-ink/70">
            Round {state.roundNumber} of {state.settings.rounds}
          </span>
          <span className="text-4xl font-bold text-white drop-shadow-[0_3px_0_#17324d66]">{PHASE_LABELS[state.phase]}</span>
        </div>
      )}
      <div className="flex-1" />
      {state.round && state.phase !== "game_over" && (
        <div className="rounded-3xl bg-white/90 px-6 py-2 text-right shadow">
          <div className="text-sm font-semibold uppercase tracking-widest text-ink/60">Category</div>
          <div className="text-3xl font-bold">{state.round.category}</div>
        </div>
      )}
      <Timer msLeft={msLeft} paused={paused} size="lg" />
    </header>
  );
}
