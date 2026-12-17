"use client";

import { createContext, useContext } from "react";
import { useNow } from "@/lib/live";
import { clock, LATE, minutes } from "@/lib/my";

const NowCtx = createContext(0);

// the only timer on the screen. rows don't take the time as a prop, so they stay put
// and only the small pieces below that read it redraw
export function NowProvider({ children }: { children: React.ReactNode }) {
  return <NowCtx.Provider value={useNow()}>{children}</NowCtx.Provider>;
}

export function Age({ since }: { since: number }) {
  const now = useContext(NowCtx);
  return <span className={`num ${minutes(since, now) >= LATE.kitchen ? "text-late" : "text-mut"}`}>{clock(since, now)}</span>;
}

// colours its box once the order is late. the children are made by the row, so a tick doesn't redo them
export function LateBox({ since, base, calm = "", late, children }: { since: number; base: string; calm?: string; late: string; children: React.ReactNode }) {
  const now = useContext(NowCtx);
  return <div className={`${base} ${minutes(since, now) >= LATE.kitchen ? late : calm}`}>{children}</div>;
}
