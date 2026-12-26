"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { Offline } from "@/components/offline";
import { Sheet } from "@/components/sheet";
import type { Person, staffStats } from "@/lib/days";
import { useLive } from "@/lib/live";
import { kyat, roleName } from "@/lib/my";
import { dateOf, took } from "./fmt";
import { RangePick } from "./range-pick";

type Stats = ReturnType<typeof staffStats>;

const card = "rounded bg-white p-4 shadow-[var(--shadow-card)]";

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-28 rounded border border-line px-3 py-1.5">
      <p className="text-[14px] leading-[1.8] text-mut">{label}</p>
      <p className="num text-lg leading-[1.8] font-bold">{children}</p>
    </div>
  );
}

// only what this person actually did, a cook has no sales and a waiter no cooking times
function Facts({ p }: { p: Person }) {
  return (
    <div className="flex flex-wrap gap-2">
      {p.qty > 0 && (
        <>
          <Fact label="ရောင်းရငွေ">{kyat(p.money)}</Fact>
          <Fact label="အော်ဒါယူတာ">{p.qty} ခု</Fact>
          <Fact label="ဘီလ်">{p.tabs} ခု</Fact>
        </>
      )}
      {p.served > 0 && (
        <>
          <Fact label="စားပွဲကို ပေးတာ">{p.served} ခု</Fact>
          <Fact label="ရပြီးကနေ ပေးတဲ့အထိ">{took(p.carry)}</Fact>
        </>
      )}
      {p.made > 0 && (
        <>
          <Fact label="လုပ်တာ">{p.made} ခု</Fact>
          <Fact label="လုပ်ချိန်">{took(p.make)}</Fact>
          <Fact label="10 မိနစ် ကျော်တာ">{p.late} ခု</Fact>
        </>
      )}
      {p.cancelled > 0 && <Fact label="ဖျက်ခိုင်းတာ">{p.cancelled} ခါ</Fact>}
    </div>
  );
}

export function Staff() {
  const [key, setKey] = useState("today");
  const [open, setOpen] = useState<number | null>(null);
  const [sort, setSort] = useState<"qty" | "make">("qty");
  const { data, online } = useLive<Stats>(`/api/days?v=staff&r=${key}`);
  const person = data?.people.find((p) => p.id === open);
  const peak = Math.max(1, ...(data?.hours.map((h) => h.n) ?? []));
  const dishes = sort === "qty" ? data?.dishes.filter((x) => x.qty > 0) : data?.dishes.filter((x) => x.make !== null).sort((a, b) => b.make! - a.make!);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3">
      <Offline online={online} />
      <div className="mx-auto max-w-3xl space-y-3">
        <RangePick value={key} onChange={setKey} />
        {data && data.people.length === 0 && <p className={`${card} text-center text-mut`}>ဘာမှ မရှိဘူး</p>}
        {data && data.people.length > 0 && (
          <>
            <section className={`${card} space-y-4`}>
              <div>
                <h2 className="text-lg leading-[1.8] font-bold">ဝန်ထမ်း တစ်ယောက်ချင်း</h2>
                <p className="text-[14px] leading-[1.8] text-mut">အချိန်တွေက ပုံမှန် ကြာတဲ့ အချိန်။ နာမည်ကို နှိပ်ရင် တစ်ရက်ချင်း ကြည့်လို့ရတယ်</p>
              </div>
              {data.people.map((p) => (
                <div key={p.id} className="border-t border-line pt-3">
                  <button onClick={() => setOpen(p.id)} className="flex min-h-12 w-full items-center gap-2 text-left">
                    <span className="min-w-0 flex-1 leading-[1.8]">
                      <b className="text-lg">{p.name}</b> <span className="text-[15px] text-mut">{roleName[p.role]}</span>
                    </span>
                    <Icon name="up" size={18} className="rotate-90 text-faint" />
                  </button>
                  <Facts p={p} />
                </div>
              ))}
            </section>

            <section className={card}>
              <h2 className="mb-2 text-lg leading-[1.8] font-bold">စားပွဲတွေ</h2>
              <div className="flex flex-wrap gap-2">
                <Fact label="တစ်ဝိုင်း ထိုင်ချိန်">{took(data.sat)}</Fact>
                <Fact label="ဘီလ် တစ်ခု ပျမ်းမျှ">{kyat(data.perBill)}</Fact>
              </div>
              {data.hours.length > 0 && (
                <>
                  <p className="mt-3 mb-1 text-[14px] leading-[1.8] text-mut">ဘယ်အချိန် လူများလဲ (ရှင်းတဲ့ ဘီလ်)</p>
                  <ul className="space-y-1">
                    {data.hours.map((h) => (
                      <li key={h.hour} className="flex items-center gap-2">
                        <span className="num w-12 shrink-0 text-mut">{h.hour}:00</span>
                        <span className="h-4 rounded-sm bg-ink" style={{ width: `${(h.n / peak) * 65}%` }} />
                        <span className="num font-semibold">{h.n}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>

            <section className={card}>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <h2 className="mr-auto text-lg leading-[1.8] font-bold">အမယ်တွေ</h2>
                {([["qty", "ရောင်းရဆုံး"], ["make", "အကြာဆုံး"]] as const).map(([k, label]) => (
                  <button
                    key={k}
                    onClick={() => setSort(k)}
                    className={`min-h-12 rounded border px-4 font-semibold whitespace-nowrap ${sort === k ? "border-ink bg-ink text-white" : "border-line2"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <ul className="divide-y divide-line">
                {dishes?.map((x) => (
                  <li key={x.name} className="flex items-baseline gap-3 py-1 leading-[1.8]">
                    <span className="min-w-0 flex-1 font-semibold break-words">{x.name}</span>
                    <span className="num text-right whitespace-nowrap text-mut">{took(x.make)}</span>
                    <span className="num w-16 text-right font-bold whitespace-nowrap">{x.qty} ခု</span>
                    <span className="num w-24 text-right text-mut">{kyat(x.money)}</span>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </div>

      {person && (
        <Sheet title={person.name} onClose={() => setOpen(null)} width={680}>
          <div className="space-y-5">
            <Facts p={person} />
            <div>
              <h3 className="mb-1 text-lg leading-[1.8] font-bold">တစ်ရက်ချင်း</h3>
              <ul className="divide-y divide-line">
                {person.days.map((x) => (
                  <li key={x.start} className="flex items-baseline gap-3 py-1.5 leading-[1.8]">
                    <span className="min-w-0 flex-1">
                      <b className="block">{dateOf(x.start)}</b>
                      <span className="block text-[15px] text-mut">
                        {[x.qty > 0 && `အော်ဒါယူတာ ${x.qty} ခု`, x.served > 0 && `ပေးတာ ${x.served} ခု`, x.made > 0 && `လုပ်တာ ${x.made} ခု`].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    {x.money > 0 && <b className="num whitespace-nowrap">{kyat(x.money)}</b>}
                  </li>
                ))}
              </ul>
            </div>
            {person.items.length > 0 && (
              <div>
                <h3 className="mb-1 text-lg leading-[1.8] font-bold">အများဆုံး ရောင်းတာ</h3>
                <ul className="divide-y divide-line">
                  {person.items.map((i) => (
                    <li key={i.name} className="flex items-baseline gap-3 py-1 leading-[1.8]">
                      <span className="min-w-0 flex-1 font-semibold">{i.name}</span>
                      <span className="num font-bold">{i.qty} ခု</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </Sheet>
      )}
    </div>
  );
}
