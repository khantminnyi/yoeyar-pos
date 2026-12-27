"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { Offline } from "@/components/offline";
import { Sheet } from "@/components/sheet";
import { useLive } from "@/lib/live";
import { kyat } from "@/lib/my";
import type { Period, period, Unit } from "@/lib/stock";
import { dateOf } from "./fmt";

const DAY = 86400_000;
const word: Record<Unit, string> = { day: "နေ့", week: "အပတ်", month: "လ" };
const short = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { timeZone: "Asia/Yangon", day: "numeric", month: "numeric" });

function nameOf(unit: Unit, p: Period) {
  if (unit === "day") return dateOf(p.from);
  if (unit === "week") return `${short(p.from)} - ${short(p.to - DAY)}`;
  return new Date(p.from).toLocaleDateString("en-GB", { timeZone: "Asia/Yangon", month: "numeric", year: "numeric" });
}

export function Compare() {
  const [unit, setUnit] = useState<Unit>("week");
  // the name is kept as it was tapped, the list can be another unit's by the time the sheet draws
  const [open, setOpen] = useState<{ at: number; title: string } | null>(null);
  const { data, online } = useLive<{ list: Period[] }>(`/api/stock?v=compare&unit=${unit}`);
  const list = data?.list ?? [];
  const most = Math.max(1, ...list.map((p) => p.sold));

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3">
      <Offline online={online} />
      <div className="mx-auto max-w-3xl space-y-3">
        <div className="flex flex-wrap gap-2">
          {([["day", "တစ်ရက်ချင်း"], ["week", "တစ်ပတ်ချင်း"], ["month", "တစ်လချင်း"]] as const).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setUnit(k)}
              className={`min-h-12 rounded border px-4 font-semibold whitespace-nowrap ${unit === k ? "border-ink bg-ink text-white" : "border-line2 bg-white"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="leading-[1.8] text-mut">ကျန်ငွေ = ရောင်းရငွေ − ဝယ်တာ − တခြား စရိတ်</p>
        <ul className="space-y-3">
          {list.map((p, i) => {
            const prev = list[i + 1];
            // a week that's only half over always looks bad next to a whole one
            const change = i > 0 && prev?.sold ? Math.round((p.sold / prev.sold - 1) * 100) : null;
            return (
              <li key={p.from}>
                <button onClick={() => setOpen({ at: p.from, title: nameOf(unit, p) })} className="w-full rounded bg-white p-4 text-left leading-[1.8] shadow-[var(--shadow-card)]">
                  <span className="flex flex-wrap items-baseline gap-x-3">
                    <b className="num flex-1 text-lg whitespace-nowrap">{nameOf(unit, p)}</b>
                    <Icon name="up" size={18} className="order-1 rotate-90 text-faint sm:order-3" />
                    {i === 0 && <span className="order-2 text-mut">မပြီးသေးဘူး</span>}
                    {change !== null && (
                      <span className="order-2 w-full text-mut sm:w-auto">
                        ရောင်းရငွေ အရင်{word[unit]}
                        {change === 0 ? "နဲ့ အတူတူပဲ" : <>ထက် <b className="num text-ink">{Math.abs(change)}%</b> {change > 0 ? "များတယ်" : "နည်းတယ်"}</>}
                      </span>
                    )}
                  </span>
                  <span className="my-1 block h-3 rounded-sm bg-ink" style={{ width: `${(p.sold / most) * 100}%` }} />
                  <Sums p={p} />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {open && <PeriodSheet unit={unit} at={open.at} title={open.title} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Sums({ p }: { p: Period }) {
  return (
    <span className="grid grid-cols-2 gap-x-4 sm:grid-cols-4">
      {([["ရောင်းရငွေ", p.sold], ["ဝယ်တာ", p.bought], ["တခြား စရိတ်", p.other], ["ကျန်ငွေ", p.left]] as const).map(([label, n], i) => (
        <span key={label} className="block">
          <span className="block text-[14px] text-mut">{label}</span>
          <b className={`num block text-lg ${i === 3 && n < 0 ? "text-alert" : ""}`}>{kyat(n)}</b>
        </span>
      ))}
    </span>
  );
}

function PeriodSheet({ unit, at, title, onClose }: { unit: Unit; at: number; title: string; onClose: () => void }) {
  const { data } = useLive<ReturnType<typeof period>>(`/api/stock?v=period&unit=${unit}&at=${at}`);
  return (
    <Sheet title={title} onClose={onClose} width={680}>
      {data && (
        <div className="space-y-5 leading-[1.8]">
          <Sums p={data.now} />
          {data.dishes.length > 0 && (
            <div>
              <h3 className="text-lg font-bold">ရောင်းရတဲ့ အမယ်တွေ</h3>
              <ul className="divide-y divide-line">
                <li className="flex gap-3 text-[14px] text-mut">
                  <span className="flex-1" />
                  <span className="w-20 text-right">အရင်{word[unit]}</span>
                  <span className="w-20 text-right">အဲဒီ{word[unit]}</span>
                  <span className="w-24 text-right">ကျပ်</span>
                </li>
                {data.dishes.map((x) => (
                  <li key={x.name} className="flex items-baseline gap-3 py-1">
                    <span className="min-w-0 flex-1 font-semibold break-words">{x.name}</span>
                    <span className="num w-20 text-right text-mut">{x.before}</span>
                    <b className="num w-20 text-right">{x.qty}</b>
                    <span className="num w-24 text-right text-mut">{kyat(x.money)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {data.stock.length > 0 && (
            <div>
              <h3 className="text-lg font-bold">ပစ္စည်းတွေ</h3>
              <ul className="divide-y divide-line">
                {data.stock.map((x) => (
                  <li key={x.id} className="flex items-baseline gap-3 py-1">
                    <span className="min-w-0 flex-1">
                      <b className="block break-words">{x.name}</b>
                      <span className="text-[15px] text-mut">
                        ဝယ်တာ {x.bought} · ထုတ်သုံးတာ {x.used} {x.unit}
                      </span>
                    </span>
                    {x.cost > 0 && <b className="num">{kyat(x.cost)}</b>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {data.costs.length > 0 && (
            <div>
              <h3 className="text-lg font-bold">တခြား စရိတ်</h3>
              <ul className="divide-y divide-line">
                {data.costs.map((c) => (
                  <li key={c.id} className="flex items-baseline gap-3 py-1">
                    <span className="min-w-0 flex-1 font-semibold break-words">{c.name}</span>
                    <b className="num">{kyat(c.amount)}</b>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}
