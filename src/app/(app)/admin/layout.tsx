import { redirect } from "next/navigation";
import { me } from "@/lib/auth";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if ((await me())?.role !== "owner") redirect("/");
  return children;
}
