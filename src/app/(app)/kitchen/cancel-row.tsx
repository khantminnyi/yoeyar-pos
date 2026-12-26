"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { TableBadge } from "@/components/ready-column";
import { useFeedback } from "@/components/toast";
import { act, ActError } from "@/lib/live";
import type { CancelAsk } from "@/lib/views";
import { Remarks } from "./remarks";
import { where } from "./shared";

export function CancelRow({ c, canAct }: { c: CancelAsk; canAct: boolean }) {
  const [busy, setBusy] = useState(false);
  const { toast } = useFeedback();
  async function decide(accept: boolean) {
    setBusy(true);
    try {
      await act({ type: "decideCancel", cancelId: c.id, accept });
      const word = c.to ? "ပြောင်း" : "ဖျက်";
      toast(accept ? `${where(c)} · ${c.name} ${word}လိုက်ပြီ` : `${where(c)} · ${c.name} လုပ်ပြီးသားလို့ ပြောလိုက်ပြီ`, { icon: accept ? (c.to ? "edit" : "xCircle") : "checkCircle" });
    } catch (e) {
      // the other counter answered it first, the list is about to drop it anyway
      if (e instanceof ActError && e.code === "no_cancel") return;
      toast("မသွားဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" });
      setBusy(false);
    }
  }
  return (
    <div className={`anim-in flex flex-wrap items-center gap-3 rounded bg-white px-3 py-2 shadow-[var(--shadow-card)] ${c.to ? "ring-2 ring-ink" : ""}`}>
      <Icon name={c.to ? "edit" : "bell"} size={26} className={`shrink-0 animate-pulse ${c.to ? "" : "text-cancel"}`} />
      <TableBadge label={c.tableLabel} kind={c.tableKind} />
      <span className="min-w-0 flex-1">
        <span className={`flex flex-wrap items-baseline gap-x-3 text-lg leading-[1.8] font-bold ${c.to ? "" : "text-cancel"}`}>
          <span>
            {c.name} <span className="num">×{c.qty}</span> {c.to ? "ပြောင်းချင်တယ်တဲ့" : "ဖျက်ချင်တယ်တဲ့"}
          </span>
          {c.askedBy && <span className="text-base font-normal whitespace-nowrap text-mut">{c.askedBy} ပြောတာ</span>}
        </span>
        {c.to ? (
          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <Side label="အရင်" qty={c.qty} from={c} />
            <span aria-hidden className="text-2xl font-bold">
              →
            </span>
            <Side label="အသစ်" qty={c.to.qty} from={c.to} strong />
          </span>
        ) : (
          <Remarks options={c.options} note={c.note} parcel={c.parcel} row />
        )}
      </span>
      {canAct && (
        <div className="flex flex-wrap gap-2">
          <button
            disabled={busy}
            onClick={() => decide(false)}
            className="flex min-h-14 items-center gap-2 rounded border-2 border-line2 bg-white px-4 font-semibold whitespace-nowrap disabled:opacity-50"
          >
            <Icon name="pot" size={20} />
            {c.to ? "လုပ်ပြီးသား၊ မပြောင်းနဲ့" : "လုပ်ပြီးသား၊ မဖျက်နဲ့"}
          </button>
          <button
            disabled={busy}
            onClick={() => decide(true)}
            className={`flex min-h-14 items-center gap-2 rounded px-5 text-lg font-bold whitespace-nowrap text-white disabled:opacity-50 ${c.to ? "bg-ink" : "bg-cancel"}`}
          >
            <Icon name="check" size={22} />
            {c.to ? "ပြောင်းမယ်" : "ဖျက်မယ်"}
          </button>
        </div>
      )}
    </div>
  );
}

// the usual choice is left out of remarks everywhere else, but "less sweet → nothing" would leave them guessing
function Side({ label, qty, from, strong }: { label: string; qty: number; from: Pick<CancelAsk, "options" | "note" | "parcel">; strong?: boolean }) {
  const plain = !from.note && !from.parcel && from.options.every((o) => o.isDefault);
  return (
    <span className={`flex min-w-0 flex-wrap items-center gap-1.5 rounded-sm border px-2 py-1 ${strong ? "border-ink" : "border-line2 opacity-70"}`}>
      <span className="text-[15px] leading-[1.8] font-semibold text-mut">{label}</span>
      <span className="num font-bold">×{qty}</span>
      {plain ? (
        <span className="text-lg leading-[1.8] font-bold">{from.options.map((o) => o.name).join("၊ ") || "ပုံမှန်"}</span>
      ) : (
        <Remarks options={from.options} note={from.note} parcel={from.parcel} row />
      )}
    </span>
  );
}
