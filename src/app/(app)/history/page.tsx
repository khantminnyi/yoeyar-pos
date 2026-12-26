"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import { useMe } from "@/components/me";
import { Offline } from "@/components/offline";
import { TableBadge } from "@/components/ready-column";
import type { Step, Visit } from "@/lib/history";
import { useLive } from "@/lib/live";
import { yangonTime } from "@/lib/lines";
import { kyat } from "@/lib/my";
import { dateOf } from "../days/fmt";

type Data = { day: number; today: number; visits: Visit[] };

const DAY = 86400_000;

// what each step says, its icon and colour. colours follow the rest of the app: ready green, cancel red
function words(s: Step): { icon: IconName; text: string; tone?: string } {
  const x = (q: number) => (q > 1 ? ` ×${q}` : "");
  switch (s.what) {
    case "order":
      return { icon: "send", text: `မှာတယ် · ${s.name}${x(s.qty)}${s.extra ? ` (${s.extra})` : ""}` };
    case "ready":
      return { icon: "cloche", text: `ရပြီ · ${s.name}${x(s.qty)}${s.took > 0 ? ` · ${s.took} မိနစ် ကြာတယ်` : ""}`, tone: "text-ready" };
    case "served":
      return { icon: "checkCircle", text: `စားပွဲကို ပေးပြီး · ${s.name}${x(s.qty)}` };
    case "cancelAsk":
      return { icon: "bell", text: `ဖျက်ဖို့ ပြောတယ် · ${s.name}${x(s.qty)}`, tone: "text-cancel" };
    case "cancelYes":
      return { icon: "xCircle", text: `ဖျက်လိုက်တယ် · ${s.name}${x(s.qty)}`, tone: "text-cancel" };
    case "cancelNo":
      return { icon: "ban", text: `မဖျက်ဘူး · ${s.name}${x(s.qty)}` };
    case "changeAsk":
      return { icon: "edit", text: `ပြောင်းဖို့ ပြောတယ် · ${s.name}${x(s.qty)} → ${s.to}` };
    case "changeYes":
      return { icon: "edit", text: `ပြောင်းလိုက်တယ် · ${s.name}${x(s.qty)} → ${s.to}` };
    case "changeNo":
      return { icon: "ban", text: `မပြောင်းဘူး · ${s.name}${x(s.qty)}` };
    case "off":
      return { icon: "trash", text: `ဘီလ်ကနေ ဖယ်တယ် · ${s.detail ?? ""}`, tone: "text-cancel" };
    case "offUndone":
      return { icon: "undo", text: `ဖယ်တာ ပြန်ထည့်တယ် · ${s.detail ?? ""}` };
    case "counted":
      return { icon: "minus", text: `သုံးတာ ရေတယ် · ${s.detail ?? ""}` };
    case "reopen":
      return { icon: "undo", text: `ရှင်းပြီးသား ပြန်ဖွင့်တယ် · ${kyat(s.amount)} ကျပ်`, tone: "text-cancel" };
    case "method":
      return { icon: "cash", text: `ငွေပေးနည်း ပြင်တယ် · ${s.detail ?? ""}` };
    case "empty":
      return { icon: "alert", text: "အော်ဒါရှိတဲ့ စားပွဲကို 0 ကျပ်နဲ့ ပိတ်တယ်", tone: "text-cancel" };
    case "paid":
      return { icon: "receipt", text: `ငွေရှင်းပြီး · ${kyat(s.amount)} ကျပ်${s.method ? ` · ${s.method}` : ""}` };
    case "joined":
      return { icon: "merge", text: "တခြားစားပွဲနဲ့ ပေါင်းလိုက်တယ်" };
  }
}

// the ones the owner would want to look at twice
const trouble = (v: Visit) => v.steps.some((s) => ["cancelYes", "off", "reopen", "empty", "method"].includes(s.what));

type Filter = "all" | "open" | "trouble";

export default function HistoryPage() {
  const me = useMe();
  const [day, setDay] = useState<number | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<Set<number>>(new Set());
  const { data, online } = useLive<Data>(me.role === "owner" ? `/api/view?v=history${day ? `&day=${day}` : ""}` : null);

  if (me.role !== "owner") {
    return (
      <main className="flex h-full flex-col items-center justify-center gap-4 p-6">
        <p className="text-lg font-semibold">ဒါ ဆိုင်ရှင်အတွက်ပဲ</p>
        <Link href="/tables" className="flex min-h-12 items-center rounded bg-brand px-5 font-bold text-white">
          စားပွဲတွေ
        </Link>
      </main>
    );
  }

  const shown = (data?.visits ?? []).filter((v) => (filter === "open" ? v.closedAt === null : filter === "trouble" ? trouble(v) : true));
  const toggle = (id: number) => setOpen((cur) => (cur.has(id) ? new Set([...cur].filter((x) => x !== id)) : new Set([...cur, id])));
  const head = "flex min-h-12 shrink-0 items-center gap-1.5 rounded border border-line2 bg-white px-3.5 font-semibold whitespace-nowrap";

  return (
    <main className="flex h-full flex-col">
      <Offline online={online} />
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-white px-4 py-2">
        <Link href="/tables" className={head}>
          <Icon name="back" size={20} />
          ပြန်
        </Link>
        <h1 className="text-2xl leading-[1.8] font-bold">အော်ဒါ မှတ်တမ်း</h1>
        <div className="flex-1" />
        {data && (
          <div className="flex items-center gap-2">
            <button onClick={() => setDay(data.day - DAY)} className={`${head} px-3`} aria-label="အရင်နေ့">
              <Icon name="back" size={20} />
            </button>
            <span className="num min-w-28 text-center font-semibold whitespace-nowrap">{data.day === data.today ? "ဒီနေ့" : dateOf(data.day)}</span>
            <button
              onClick={() => setDay(data.day + DAY)}
              disabled={data.day >= data.today}
              className={`${head} px-3 disabled:opacity-40`}
              aria-label="နောက်နေ့"
            >
              <Icon name="back" size={20} className="rotate-180" />
            </button>
          </div>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <div className="mx-auto max-w-3xl space-y-2">
          <div className="flex flex-wrap gap-2 pb-1">
            {(
              [
                ["all", "အားလုံး"],
                ["open", "မရှင်းရသေး"],
                ["trouble", "ဖျက်တာ၊ ပြင်တာ ရှိတာ"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setFilter(k)}
                className={`min-h-12 rounded border px-4 font-semibold whitespace-nowrap ${filter === k ? "border-ink bg-ink text-white" : "border-line2 bg-white"}`}
              >
                {label}
              </button>
            ))}
          </div>

          {data && shown.length === 0 && <p className="py-10 text-center text-lg text-mut">အော်ဒါ မရှိဘူး</p>}

          {shown.map((v) => {
            const isOpen = open.has(v.tabId);
            return (
              <section key={v.tabId} className="overflow-hidden rounded bg-white shadow-[var(--shadow-card)]">
                <button onClick={() => toggle(v.tabId)} className="flex w-full items-center gap-3 px-3 py-2 text-left">
                  <TableBadge label={`${v.label}${v.part ?? ""}`} kind={v.kind} />
                  <div className="min-w-0 flex-1 leading-[1.8]">
                    <p className="font-semibold">
                      <span className="num">
                        {yangonTime(v.openedAt)}
                        {v.closedAt !== null && ` - ${yangonTime(v.closedAt)}`}
                      </span>
                      {v.waiter && <span className="text-mut"> · {v.waiter}</span>}
                    </p>
                    <p className="text-[15px] text-mut">
                      {v.closedAt === null ? "မရှင်းရသေးဘူး" : v.total === null ? "တခြားစားပွဲနဲ့ ပေါင်းလိုက်တယ်" : `${kyat(v.total)} ကျပ်${v.method ? ` · ${v.method}` : ""}`}
                    </p>
                  </div>
                  {trouble(v) && <Icon name="alert" size={20} className="shrink-0 text-cancel" />}
                  <Icon name="down" size={18} className={`shrink-0 text-faint transition-transform ${isOpen ? "rotate-180" : ""}`} />
                </button>
                {isOpen && (
                  <ol className="border-t border-line px-3 py-2">
                    {v.steps.length === 0 && <li className="py-1 text-mut">ဘာမှ မမှာခဲ့ဘူး</li>}
                    {v.steps.map((s, i) => {
                      const w = words(s);
                      return (
                        <li key={i} className="flex items-start gap-2.5 py-1 leading-[1.8]">
                          <span className="num w-12 shrink-0 text-mut">{yangonTime(s.at)}</span>
                          <Icon name={w.icon} size={18} className={`mt-[7px] shrink-0 ${w.tone ?? "text-mut"}`} />
                          <span className="min-w-0 flex-1 break-words">
                            {w.text}
                            {s.who && <span className="text-mut"> · {s.who}</span>}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </main>
  );
}
