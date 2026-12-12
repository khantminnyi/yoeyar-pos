"use client";

import { createContext, useContext } from "react";
import type { Me } from "@/lib/auth";

const Ctx = createContext<Me | null>(null);

export function MeProvider({ me, children }: { me: Me; children: React.ReactNode }) {
  return <Ctx.Provider value={me}>{children}</Ctx.Provider>;
}

export function useMe() {
  const m = useContext(Ctx);
  if (!m) throw new Error("useMe outside the app layout");
  return m;
}
