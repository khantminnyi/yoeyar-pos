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
      toast(accept ? `${where(c)} · ${c.name} ဖျက်လိုက်ပြီ` : `${where(c)} · ${c.name} လုပ်ပြီးသားလို့ ပြောလိုက်ပြီ`, { icon: accept ? "xCircle" : "checkCircle" });
    } catch (e) {
      // the other counter answered it first, the list is about to drop it anyway
      if (e instanceof ActError && e.code === "no_cancel") return;
      toast("မသွားဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" });
      setBusy(false);
    }
  }
  return (
    <div className="anim-in flex flex-wrap items-center gap-3 rounded bg-white px-3 py-2 shadow-[var(--shadow-card)]">
      <Icon name="bell" size={26} className="shrink-0 animate-pulse text-cancel" />
      <TableBadge label={c.tableLabel} kind={c.tableKind} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline gap-x-3 text-lg leading-[1.8] font-bold text-cancel">
          <span>
            {c.name} <span className="num">×{c.qty}</span> ဖျက်ချင်တယ်တဲ့
          </span>
          {c.askedBy && <span className="text-base font-normal whitespace-nowrap text-mut">{c.askedBy} ပြောတာ</span>}
        </span>
        <Remarks options={c.options} note={c.note} parcel={c.parcel} row />
      </span>
      {canAct && (
        <div className="flex flex-wrap gap-2">
          <button
            disabled={busy}
            onClick={() => decide(false)}
            className="flex min-h-14 items-center gap-2 rounded border-2 border-line2 bg-white px-4 font-semibold whitespace-nowrap disabled:opacity-50"
          >
            <Icon name="pot" size={20} />
            လုပ်ပြီးသား၊ မဖျက်နဲ့
          </button>
          <button
            disabled={busy}
            onClick={() => decide(true)}
            className="flex min-h-14 items-center gap-2 rounded bg-cancel px-5 text-lg font-bold whitespace-nowrap text-white disabled:opacity-50"
          >
            <Icon name="check" size={22} />
            ဖျက်မယ်
          </button>
        </div>
      )}
    </div>
  );
}
