"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Character } from "@/components/Character";
import { JoinForm } from "@/components/JoinForm";

export default function Home() {
  const router = useRouter();
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center gap-6 px-5 py-8">
      <div className="flex items-end gap-1">
        <Character id="home-a" hat="#e63946" scarf="#fcbf49" size={64} mood="cheer" />
        <Character id="home-b" hat="#2a9d8f" scarf="#f77f00" size={64} />
      </div>
      <h1 className="text-center text-5xl font-bold text-white drop-shadow-[0_3px_0_#17324d55]">Snowball Fight</h1>
      <p className="-mt-3 text-center font-medium text-ink/80">Find the Spies hiding in your snow fort.</p>
      <div className="snow-card w-full p-6">
        <JoinForm onJoined={(code) => router.push(`/play/${code}`)} />
      </div>
      <Link href="/host" className="btn btn-secondary">
        🏰 Host a game on this screen
      </Link>
      <Link href="/how-to-play" className="font-semibold text-ink/80 underline underline-offset-4">
        📖 How to play
      </Link>
    </main>
  );
}
