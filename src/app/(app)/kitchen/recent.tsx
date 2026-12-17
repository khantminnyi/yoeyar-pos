"use client";

import { Icon } from "@/components/icons";
import type { RecentLine } from "@/lib/views";
import { where } from "./shared";

// newest first so the one you just did is under your thumb. once the waiter has carried it the kitchen can't take it back
export function Recent({ lines, canAct, undo }: { lines: RecentLine[]; canAct: boolean; undo: (ids: string[]) => Promise<void> }) {
  return (
    <div className="flex items-center gap-2 overflow-x-auto border-t border-line bg-white px-4 py-2">
      <span className="shrink-0 font-semibold whitespace-nowrap text-mut">ခုနက ရတာတွေ</span>
      {lines.slice(0, 6).map((l) => (
        <span key={l.id} className="flex min-h-12 shrink-0 items-center gap-2 rounded border border-line pl-2.5 whitespace-nowrap">
          <span className="font-bold">{where(l)}</span>
          <span>
            {l.name} <span className="num">×{l.qty}</span>
          </span>
          {l.status === "ready" && canAct ? (
            <button onClick={() => undo([l.id])} className="flex min-h-12 items-center gap-1 rounded bg-canvas px-3.5 font-semibold text-ink">
              <Icon name="undo" size={16} />
              မရသေး
            </button>
          ) : l.status === "served" ? (
            <span className="flex items-center gap-1 pr-2 text-[15px] text-mut">
              <Icon name="checkCircle" size={16} />
              ပေးပြီး
            </span>
          ) : (
            <span />
          )}
        </span>
      ))}
    </div>
  );
}
