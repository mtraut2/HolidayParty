"use client";
import { useRouter } from "next/navigation";
import { HowToPlay } from "@/components/HowToPlay";

export default function HowToPlayPage() {
  const router = useRouter();
  return <HowToPlay onClose={() => router.push("/")} />;
}
