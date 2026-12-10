"use client";
import { useEffect, useState } from "react";
import { MAX_NAME_LENGTH } from "@/lib/game/rules";
import { api } from "@/lib/client/api";
import { storage } from "@/lib/client/storage";

export function JoinForm({ initialCode = "", onJoined }: { initialCode?: string; onJoined: (code: string) => void }) {
  const [code, setCode] = useState(initialCode.toUpperCase());
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setName(storage.lastName() ?? "");
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (c.length !== 4) return setError("Room codes are 4 letters.");
    setBusy(true);
    setError(null);
    try {
      const res = await api.join(c, name, storage.playerToken(c));
      storage.setPlayerToken(c, res.token);
      storage.setLastName(name.trim());
      onJoined(c);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't join.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1">
        <span className="text-sm font-semibold uppercase tracking-wide text-ink/70">Room code</span>
        <input
          className="field text-center text-3xl tracking-[0.4em] uppercase"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/[^a-z]/gi, "").slice(0, 4).toUpperCase())}
          placeholder="ABCD"
          autoCapitalize="characters"
          autoComplete="off"
          inputMode="text"
          aria-label="Room code"
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-semibold uppercase tracking-wide text-ink/70">Your name</span>
        <input
          className="field"
          value={name}
          onChange={(e) => setName(e.target.value.slice(0, MAX_NAME_LENGTH))}
          placeholder="Snow Champ"
          maxLength={MAX_NAME_LENGTH}
          autoComplete="nickname"
          aria-label="Your name"
        />
        <span className="self-end text-xs text-ink/50">
          {name.length}/{MAX_NAME_LENGTH}
        </span>
      </label>
      {error && <p className="rounded-xl bg-berry/10 px-4 py-2 font-semibold text-berry">{error}</p>}
      <button className="btn btn-primary text-xl" disabled={busy || !name.trim() || code.length !== 4}>
        {busy ? "Joining…" : "Join the Fort ❄️"}
      </button>
    </form>
  );
}
