"use client";
import { useEffect, useState } from "react";

type PackWord = { word: string; alternates?: string[] };
type Pack = { id: string; name: string; category: string; words: PackWord[] };
type EditablePack = { id: string; name: string; category: string; text: string };

const KEY = "snowball:admin";

// One word per line. Alternates after a "|", separated by commas:  Snowman | snow man, frosty
function toText(words: PackWord[]): string {
  return words.map((w) => (w.alternates?.length ? `${w.word} | ${w.alternates.join(", ")}` : w.word)).join("\n");
}
function fromText(text: string): PackWord[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [word, alts] = line.split("|");
      const alternates = (alts ?? "").split(",").map((a) => a.trim()).filter(Boolean);
      return alternates.length ? { word: word.trim(), alternates } : { word: word.trim() };
    });
}
const toEditable = (p: Pack): EditablePack => ({ id: p.id, name: p.name, category: p.category, text: toText(p.words) });
const toPacks = (e: EditablePack[]): Pack[] => e.map((p) => ({ id: p.id, name: p.name, category: p.category, words: fromText(p.text) }));

export default function AdminPage() {
  const [password, setPassword] = useState("");
  const [authed, setAuthed] = useState(false);
  const [packs, setPacks] = useState<EditablePack[]>([]);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  async function call(method: "GET" | "PUT", body?: unknown, pw = password) {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/packs", {
        method,
        headers: { "Content-Type": "application/json", "x-admin-password": pw },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Request failed");
      setPacks((data.packs as Pack[]).map(toEditable));
      setDirty(false);
      return true;
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : "Something went wrong", error: true });
      return false;
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const saved = sessionStorage.getItem(KEY);
    if (saved) {
      setPassword(saved);
      void call("GET", undefined, saved).then((ok) => setAuthed(ok));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = (i: number, patch: Partial<EditablePack>) => {
    setPacks((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));
    setDirty(true);
  };

  if (!authed)
    return (
      <main className="flex min-h-dvh items-center justify-center p-6">
        <form
          className="snow-card flex w-full max-w-sm flex-col gap-4 p-8"
          onSubmit={async (e) => {
            e.preventDefault();
            setMessage(null);
            if (await call("GET")) {
              sessionStorage.setItem(KEY, password);
              setAuthed(true);
            }
          }}
        >
          <h1 className="text-3xl font-bold">Word pack admin</h1>
          <input type="password" className="field" placeholder="Admin password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
          {message && <p className="font-semibold text-berry">{message.text}</p>}
          <button className="btn btn-primary" disabled={busy || !password}>
            Unlock
          </button>
        </form>
      </main>
    );

  const total = packs.reduce((n, p) => n + fromText(p.text).length, 0);

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-5 px-5 py-8">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="flex-1 text-4xl font-bold text-white drop-shadow-[0_3px_0_#17324d55]">Word packs</h1>
        <button
          className="btn btn-secondary px-4 py-2"
          onClick={() => {
            const blob = new Blob([JSON.stringify({ packs: toPacks(packs) }, null, 2)], { type: "application/json" });
            const a = document.createElement("a");
            a.href = URL.createObjectURL(blob);
            a.download = "word-packs.json";
            a.click();
          }}
        >
          ⬇️ Export JSON
        </button>
        <button
          className="btn btn-secondary px-4 py-2"
          disabled={busy}
          onClick={() => confirm("Replace every pack with the defaults from src/data/word-packs.json?") && call("PUT", { reset: true }).then((ok) => ok && setMessage({ text: "Restored the default packs." }))}
        >
          ↩️ Reset to defaults
        </button>
        <button
          className="btn btn-primary px-6 py-2"
          disabled={busy || !dirty}
          onClick={() => call("PUT", { packs: toPacks(packs) }).then((ok) => ok && setMessage({ text: "Saved! New games will use these words." }))}
        >
          💾 Save
        </button>
      </header>
      <p className="rounded-2xl bg-white/80 px-4 py-3">
        One Password per line. Add accepted alternate answers after a <code className="font-bold">|</code>, separated by commas, e.g.{" "}
        <code className="font-bold">Hot Cocoa | hot chocolate, cocoa</code>. {total} words in {packs.length} packs.
        {dirty && <span className="ml-2 font-bold text-ember">Unsaved changes</span>}
      </p>
      {message && (
        <p className={`rounded-2xl px-4 py-2 font-semibold ${message.error ? "bg-berry/10 text-berry" : "bg-pine/10 text-pine"}`}>{message.text}</p>
      )}
      {packs.map((p, i) => (
        <section key={i} className="snow-card flex flex-col gap-3 p-5">
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
            <label className="flex flex-col gap-1 text-sm font-semibold">
              Pack name
              <input className="field py-2 text-lg" value={p.name} onChange={(e) => update(i, { name: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              Category (shown to everyone)
              <input className="field py-2 text-lg" value={p.category} onChange={(e) => update(i, { category: e.target.value })} />
            </label>
            <button
              className="self-end rounded-full px-4 py-2 font-semibold text-berry hover:bg-berry/10"
              onClick={() => {
                if (!confirm(`Delete the pack "${p.name}"?`)) return;
                setPacks((ps) => ps.filter((_, j) => j !== i));
                setDirty(true);
              }}
            >
              Delete
            </button>
          </div>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Words ({fromText(p.text).length})
            <textarea
              className="field min-h-48 font-mono text-base"
              value={p.text}
              onChange={(e) => update(i, { text: e.target.value })}
              placeholder={"Team Offsite\nCoffee Machine | coffee maker"}
            />
          </label>
        </section>
      ))}
      <button
        className="btn btn-secondary self-start"
        onClick={() => {
          const n = packs.length + 1;
          setPacks((ps) => [...ps, { id: `custom-${Date.now().toString(36)}`, name: `New Pack ${n}`, category: "Category", text: "" }]);
          setDirty(true);
        }}
      >
        ➕ Add a pack
      </button>
    </main>
  );
}
