"use client";

import { memo } from "react";
import { Icon } from "@/components/icons";
import { TableBadge } from "@/components/ready-column";
import type { KitchenTicket, Line } from "@/lib/views";
import { Age, LateBox } from "./now";
import { Remarks } from "./remarks";
import { leftOf, same, where, type Mark } from "./shared";

export function Tick({ on, size = 48 }: { on: boolean; size?: number }) {
  return (
    <span
      style={{ width: size, height: size }}
      className={`flex shrink-0 items-center justify-center rounded border-2 transition-colors ${
        on ? "border-ready bg-ready text-white" : "border-ready/60 bg-white text-ready"
      }`}
    >
      <Icon name="check" size={size * 0.5} />
    </span>
  );
}

type Props = { t: KitchenTicket; tickedKey: string; fresh: boolean; canAct: boolean; mark: Mark };

export const Ticket = memo(function Ticket({ t, tickedKey, fresh, canAct, mark }: Props) {
  const done = leftOf(tickedKey);
  const qty = (l: Line) => done.get(l.id) ?? l.qty;
  const left = t.lines.filter((l) => qty(l) > 0);
  const leftQty = left.reduce((s, l) => s + qty(l), 0);
  const withWhere = (l: Line) => ({ ...l, tableLabel: t.tableLabel, tableKind: t.tableKind });
  return (
    <LateBox
      since={t.sentAt}
      base={`anim-in overflow-hidden rounded bg-white shadow-[var(--shadow-card)] ${fresh ? "anim-flash outline-4 outline-ink" : ""}`}
      slow=""
      late="ring-2 ring-late"
    >
      <LateBox since={t.sentAt} base="flex items-center gap-3 px-3 py-2" slow="bg-slow-light" late="bg-late-light">
        <TableBadge label={t.tableLabel} kind={t.tableKind} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{t.waiterName}</p>
          {t.round > 1 && <p className="text-[15px] text-mut">ထပ်မှာတာ</p>}
        </div>
        {fresh && <span className="rounded-sm bg-ink px-2 font-bold whitespace-nowrap text-white">အသစ်</span>}
        <span className="flex items-center gap-1 font-bold whitespace-nowrap">
          <Icon name="clock" size={17} />
          <Age since={t.sentAt} />
        </span>
      </LateBox>
      {t.tabNote && (
        <p className="mx-3 mb-1.5 flex items-start gap-2 rounded-sm border-l-4 border-note bg-note-light px-3 text-xl leading-[1.8] font-bold text-note">
          <Icon name="note" size={22} className="mt-[7px] shrink-0" />
          {t.tabNote}
        </p>
      )}
      {t.lines.map((l) => {
        const n = qty(l);
        const on = n === 0;
        return (
          <button
            key={l.id}
            disabled={!canAct || on}
            onClick={() => mark([withWhere(l)], n > 1 && !l.pieces ? `${where(t)} · ${l.name} 1 ခု ရပြီ` : `${where(t)} · ${l.name} ရပြီ`, true)}
            className={`flex w-full flex-wrap items-center gap-x-3 border-t border-line px-3 py-2.5 text-left transition-colors ${on ? "bg-ready-light" : ""}`}
          >
            <span className={`num w-9 shrink-0 text-center text-2xl font-bold ${on ? "text-ready" : ""}`}>{on ? l.qty : n}</span>
            <span className={`min-w-0 flex-1 text-lg leading-[1.8] font-semibold ${on ? "text-ready line-through" : ""}`}>{l.name}</span>
            {canAct && <Tick on={on} />}
            {/* under the name and the tick, a long remark needs the whole width */}
            <span className="block w-full">
              <Remarks options={l.options} note={l.note} parcel={l.parcel} />
              {l.pendingCancel > 0 && (
                <span className={`mt-1 flex items-center gap-1 font-semibold ${l.changing ? "" : "text-cancel"}`}>
                  <Icon name={l.changing ? "edit" : "bell"} size={16} />
                  {l.changing ? "ပြောင်းချင်တယ်တဲ့၊ အပေါ်မှာ ဖြေပါ" : `${l.pendingCancel} ခု ဖျက်ချင်တယ်တဲ့`}
                </span>
              )}
            </span>
          </button>
        );
      })}
      {canAct && leftQty > 1 && (
        <button
          onClick={() => mark(left.map(withWhere), `${where(t)} · အကုန်ရပြီ`)}
          className="flex min-h-14 w-full items-center justify-center gap-2 border-t border-line bg-ready text-lg font-bold whitespace-nowrap text-white"
        >
          <Icon name="checks" size={22} />
          အကုန်ရပြီ
        </button>
      )}
    </LateBox>
  );
}, (a, b) => a.tickedKey === b.tickedKey && a.fresh === b.fresh && a.canAct === b.canAct && a.mark === b.mark && same(a.t, b.t));
