import { redirect } from "next/navigation";
import { me, homeFor } from "@/lib/auth";

export default async function Home() {
  const who = await me();
  redirect(who ? homeFor(who.role) : "/login");
}
