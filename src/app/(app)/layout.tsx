import { redirect } from "next/navigation";
import { me } from "@/lib/auth";
import { MeProvider } from "@/components/me";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const who = await me();
  if (!who) redirect("/login");
  return <MeProvider me={who}>{children}</MeProvider>;
}
