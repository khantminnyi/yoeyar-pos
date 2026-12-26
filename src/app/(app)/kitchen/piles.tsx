"use client";

import { memo, useMemo } from "react";
import { Icon } from "@/components/icons";
import type { KitchenTicket, Line } from "@/lib/views";
import { Age, LateBox } from "./now";
import { Remarks } from "./remarks";
import { leftOf, same, where, type Mark, type Where } from "./shared";

type Pile = { key: string; sample: Line; parts: (Line & Where)[]; oldest: number };

// same item, same choices, same remark, same parcel-or-not: cook them together
export function makePiles(tickets: KitchenTicket[]) {
  const piles = new Map<string, Pile>();
  for (const t of tickets) {
    for (const l of t.lines) {
      const key = `${l.itemId ?? l.name}|${l.options.map((o) => `${o.group}:${o.name}`).sort().join(",")}|${l.note ?? ""}|${l.parcel ? "p" : ""}`;
      const p = piles.get(key) ?? { key, sample: l, parts: [], oldest: Infinity };
      p.parts.push({ ...l, tableLabel: t.tableLabel, tableKind: t.tableKind });
      p.oldest = Math.min(p.oldest, l.createdAt);
      piles.set(key, p);
    }
  }
  return [...piles.values()].sort((a, b) => a.oldest - b.oldest);
}

export function usePiles(tickets: KitchenTicket[]) {
  return useMemo(() => makePiles(tickets), [tickets]);
}

type Props = { p: Pile; tickedKey: string; fresh: boolean; canAct: boolean; mark: Mark };

export const PileCard = memo(function PileCard({ p, tickedKey, fresh, canAct, mark }: Props) {
  const tapped = leftOf(tickedKey);
  const qty = (x: Line) => tapped.get(x.id) ?? x.qty;
  const left = p.parts.filter((x) => qty(x) > 0);
  const total = left.reduce((s, x) => s + qty(x), 0);
  const done = left.length === 0;
  return (
    <LateBox
      since={p.oldest}
      base={`anim-in rounded border-2 p-3 transition-colors ${fresh ? "anim-flash outline-4 outline-ink" : ""}`}
      calm={done ? "border-ready/40 bg-ready-light" : "border-line bg-white"}
      slow={done ? "border-ready/40 bg-ready-light" : "border-slow bg-slow-light"}
      late={done ? "border-ready/40 bg-ready-light" : "border-late bg-late-light"}
    >
      <div className="flex items-start gap-3">
        <span className={`num flex min-h-14 min-w-14 items-center justify-center rounded px-2 text-3xl font-bold text-white ${done ? "bg-ready" : "bg-ink"}`}>
          {done ? <Icon name="check" size={28} /> : total}
        </span>
        <p className="min-w-0 flex-1 self-center text-xl leading-[1.8] font-bold">{p.sample.name}</p>
        <span className="flex items-center gap-1 pt-1 font-semibold whitespace-nowrap">
          <Icon name="clock" size={16} />
          <Age since={p.oldest} />
        </span>
      </div>
      <Remarks options={p.sample.options} note={p.sample.note} parcel={p.sample.parcel} />
      <div className="mt-3 flex flex-wrap gap-2">
        {p.parts.map((x) => {
          const n = qty(x);
          const on = n === 0;
          return (
            <button
              key={x.id}
              disabled={!canAct || on}
              onClick={() => mark([x], n > 1 ? `${where(x)} · ${x.name} 1 ခု ရပြီ` : `${where(x)} · ${x.name} ရပြီ`, true)}
              className={`flex min-h-12 items-center gap-2 rounded border-2 pr-3 pl-1.5 font-bold whitespace-nowrap transition-colors ${
                on ? "border-ready bg-ready text-white" : "border-line2 bg-white"
              }`}
            >
              <span
                className={`num flex min-h-8 min-w-8 items-center justify-center gap-1 rounded px-1.5 ${
                  on ? "bg-white/20" : x.tableKind === "takeaway" ? "bg-ink text-white" : "bg-table"
                }`}
              >
                {x.tableKind === "takeaway" && <Icon name="bag" size={14} />}
                {x.tableLabel}
              </span>
              <span className="num">×{on ? x.qty : n}</span>
              {x.pendingCancel > 0 && !on && <Icon name={x.changing ? "edit" : "bell"} size={18} className={`animate-pulse ${x.changing ? "" : "text-cancel"}`} />}
              {on && <Icon name="check" size={18} />}
            </button>
          );
        })}
        {canAct && total > 1 && (
          <button
            onClick={() => mark(left, `${p.sample.name} ${total} ခု ရပြီ`)}
            className="ml-auto flex min-h-12 items-center gap-2 rounded bg-ready px-4 font-bold whitespace-nowrap text-white"
          >
            <Icon name="checks" size={20} />
            အကုန်ရပြီ
          </button>
        )}
      </div>
    </LateBox>
  );
}, (a, b) => a.tickedKey === b.tickedKey && a.fresh === b.fresh && a.canAct === b.canAct && a.mark === b.mark && same(a.p, b.p));
