import { HostApp } from "@/components/host/HostApp";

export default async function HostRoomPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ dev?: string }>;
}) {
  const { code } = await params;
  const { dev } = await searchParams;
  return <HostApp code={code.toUpperCase()} dev={dev === "1"} />;
}
