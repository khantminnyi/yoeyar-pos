"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { useFeedback } from "@/components/toast";
import { act } from "@/lib/live";
import type { Line } from "@/lib/views";

// four cigarettes went out and two came back. one tap is one piece, and the next tap waits for the
// server so the bill never shows a count it doesn't have
export function UsedCount({ l, name = false, onCount, onBusy }: { l: Line; name?: boolean; onCount?: (used: number) => void; onBusy?: (busy: boolean) => void }) {
  const { toast } = useFeedback();
  const [want, setWant] = useState<number | null>(null);
  // the answer can beat the fresh list, keep showing the new count until it's in
  const [had, setHad] = useState(l.qty);
  if (had !== l.qty) {
    setHad(l.qty);
    setWant(null);
  }
  const [busy, setBusy] = useState(false);
  const out = l.qty + l.unused;
  const used = want ?? l.qty;

  async function set(n: number) {
    if (busy || n < 0 || n > out) return;
    setBusy(true);
    onBusy?.(true);
    setWant(n);
    onCount?.(n);
    try {
      await act({ type: "used", lineId: l.id, used: n });
    } catch {
      setWant(null);
      toast("မသွားဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" });
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  }

  const step = "flex h-12 w-12 items-center justify-center rounded border-2 border-line2 bg-white transition-transform active:scale-[0.95] disabled:opacity-40";
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="min-w-0 flex-1 leading-[1.8]">
        {name && <span className="block font-semibold break-words">{l.name}</span>}
        <span className="text-mut">
          ချထားတာ <b className="num text-ink">{out}</b> · သုံးတာ
        </span>
      </span>
      <span className="flex items-center gap-2">
        <button onClick={() => set(used - 1)} disabled={busy || used <= 0} aria-label="လျှော့မယ်" className={step}>
          <Icon name="minus" size={22} />
        </button>
        <span className="num w-8 text-center text-2xl font-bold">{used}</span>
        <button onClick={() => set(used + 1)} disabled={busy || used >= out} aria-label="တိုးမယ်" className={step}>
          <Icon name="plus" size={22} />
        </button>
      </span>
    </div>
  );
}
