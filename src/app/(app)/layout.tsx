import { redirect } from "next/navigation";
import { me } from "@/lib/auth";
import { MeProvider } from "@/components/me";
import { Feedback } from "@/components/toast";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const who = await me();
  if (!who) redirect("/login");
  return (
    <MeProvider me={who}>
      <Feedback>{children}</Feedback>
    </MeProvider>
  );
}
