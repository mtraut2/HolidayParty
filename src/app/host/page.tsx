"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { api } from "@/lib/client/api";
import { storage } from "@/lib/client/storage";
import { Character } from "@/components/Character";

function CreateRoom() {
  const router = useRouter();
  const search = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState("");

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const res = await api.createRoom();
      storage.setHostToken(res.code, res.hostToken);
      storage.setHostPin(res.code, res.pin);
      router.push(`/host/${res.code}${search.get("dev") === "1" ? "?dev=1" : ""}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't create a room.");
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-6 px-6">
      <Character id="host-page" hat="#f77f00" scarf="#e63946" size={110} mood="cheer" />
      <h1 className="text-center text-5xl font-bold text-white drop-shadow-[0_3px_0_#17324d55]">Host Snowball Fight</h1>
      <div className="snow-card flex w-full flex-col gap-4 p-8 text-center">
        <p className="text-lg">
          Put this screen on the TV (or share it in your call). Players join on their phones.
        </p>
        <button className="btn btn-primary text-2xl" onClick={create} disabled={busy}>
          {busy ? "Building the fort…" : "Create a room"}
        </button>
        {error && <p className="font-semibold text-berry">{error}</p>}
        <hr className="border-ice" />
        <p className="text-sm text-ink/70">Already have a room? Open it here to take over hosting (you'll need the host PIN).</p>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (code.length === 4) router.push(`/host/${code}`);
          }}
        >
          <input
            className="field text-center uppercase tracking-[0.3em]"
            value={code}
            placeholder="CODE"
            onChange={(e) => setCode(e.target.value.replace(/[^a-z]/gi, "").slice(0, 4).toUpperCase())}
          />
          <button className="btn btn-secondary" disabled={code.length !== 4}>
            Open
          </button>
        </form>
      </div>
    </main>
  );
}

export default function HostPage() {
  return (
    <Suspense>
      <CreateRoom />
    </Suspense>
  );
}
