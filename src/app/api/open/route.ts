import { redirect } from "next/navigation";
import { isRemote, logInOwnerHere, takeOpenKey } from "@/lib/auth";

// only for the browser on the laptop itself, see takeOpenKey
export async function GET(req: Request) {
  const here = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.get("host") ?? "");
  if (here && !(await isRemote()) && takeOpenKey(new URL(req.url).searchParams.get("key")) && (await logInOwnerHere())) redirect("/tables");
  redirect("/login");
}
