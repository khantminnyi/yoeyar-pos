"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { useMe } from "@/components/me";
import { Offline } from "@/components/offline";
import { ReadyColumn } from "@/components/ready-column";
import { act, useLive, useNow } from "@/lib/live";
import { clock, LATE, minutes } from "@/lib/my";
import type { BoardTable, ReadyLine } from "@/lib/views";

type Board = { tables: BoardTable[]; ready: ReadyLine[] };

export default function Tables() {
  const { data, online } = useLive<Board>("/api/view?v=board");
  const router = useRouter();
  const me = useMe();
  const [opening, setOpening] = useState<number | "ta" | null>(null);

  async function open(t: BoardTable) {
    if (t.tabId) return router.push(`/tab/${t.tabId}`);
    setOpening(t.id);
    try {
      const r = await act<{ tabId: number }>({ type: "open", tableId: t.id });
      router.push(`/tab/${r.tabId}`);
    } finally {
      setOpening(null);
    }
  }

  async function takeaway() {
    setOpening("ta");
    try {
      const r = await act<{ tabId: number }>({ type: "takeaway" });
      router.push(`/tab/${r.tabId}`);
    } finally {
      setOpening(null);
    }
  }

  return (
    <main className="grid h-full grid-cols-[300px_1fr]">
      <Offline online={online} />
      <ReadyColumn ready={data?.ready ?? []} active="tables" />
      <section className="flex min-h-0 flex-col">
        <header className="flex items-center gap-5 border-b border-line bg-white px-4 py-2.5">
          <h1 className="text-xl font-bold">စားပွဲတွေ</h1>
          <div className="flex gap-3.5 text-[13px] text-mut">
            <Key color="var(--color-wait)">စောင့်နေ</Key>
            <Key color="var(--color-ready)">ရပြီ</Key>
            <Key color="var(--color-late)">ကြာနေပြီ</Key>
          </div>
          <div className="flex-1" />
          {me.role === "owner" && (
            <a href="/admin" className="flex items-center gap-1.5 rounded border border-line2 px-3 py-0.5 font-semibold">
              <Icon name="settings" size={16} />
              ပြင်မယ်
            </a>
          )}
          {(me.role === "owner" || me.role === "cashier") && (
            <>
              <a href="/kitchen?s=food" className="rounded border border-line2 px-3 py-0.5 font-semibold">
                မီးဖိုချောင်
              </a>
              <a href="/kitchen?s=drink" className="rounded border border-line2 px-3 py-0.5 font-semibold">
                လက်ဖက်ရည် ကောင်တာ
              </a>
            </>
          )}
          <button
            onClick={takeaway}
            disabled={opening !== null}
            className="flex items-center gap-2 rounded bg-brand px-4 py-1 font-bold text-white disabled:opacity-60"
          >
            <Icon name="bag" size={18} />
            ပါဆယ်အသစ်
          </button>
        </header>
        <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-5 gap-2.5 overflow-y-auto p-4">
          {data?.tables.map((t) => <Tile key={t.id} t={t} busy={opening === t.id} onOpen={() => open(t)} />)}
        </div>
      </section>
    </main>
  );
}

function Key({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      <i className="block h-2.5 w-2.5 rounded-full" style={{ background: color }} />
      {children}
    </span>
  );
}

function Tile({ t, busy, onOpen }: { t: BoardTable; busy: boolean; onOpen: () => void }) {
  const me = useMe();
  const now = useNow();
  const label = t.kind === "takeaway" ? `ပါဆယ် ${t.label}` : t.label;

  if (!t.tabId) {
    return (
      <button
        onClick={onOpen}
        disabled={busy}
        className="flex min-h-[100px] flex-col justify-between rounded border border-dashed border-line2 px-3.5 py-2 text-left disabled:opacity-50"
      >
        <span className="text-2xl font-semibold text-[#aab3ae]">{label}</span>
        <span className="flex items-center gap-1 text-[13px] text-mut">
          <Icon name="plus" size={14} />
          အသစ်ဖွင့်
        </span>
      </button>
    );
  }

  const late = t.oldestWaitingAt !== null && t.waiting > 0 && minutes(t.oldestWaitingAt, now) >= LATE.kitchen;
  const state = late ? "late" : t.ready > 0 ? "ready" : t.waiting > 0 ? "wait" : "idle";
  const bar = { late: "var(--color-late)", ready: "var(--color-ready)", wait: "var(--color-wait)", idle: "transparent" }[state];
  const text = {
    late: `${minutes(t.oldestWaitingAt!, now)} မိနစ် ကြာပြီ`,
    ready: `${t.ready} ခု ရပြီ`,
    wait: `${t.waiting} ခု စောင့်နေ`,
    idle: t.waiting + t.ready === 0 ? "အကုန်ပေးပြီး" : "",
  }[state];
  const color = { late: "text-late", ready: "text-ready", wait: "text-wait", idle: "text-mut" }[state];

  return (
    <button
      onClick={onOpen}
      className={`relative flex min-h-[100px] flex-col justify-between overflow-hidden rounded border py-2 pr-3 pl-4 text-left ${
        state === "late" ? "border-[#f0cfb2] bg-late-light" : "border-line bg-white"
      }`}
    >
      <i className="absolute inset-y-0 left-0 w-1" style={{ background: bar }} />
      <span className="flex items-baseline justify-between">
        <span className={`font-bold ${t.kind === "takeaway" ? "text-lg" : "text-2xl"}`}>{label}</span>
        <span className={`num flex items-center gap-1 text-[14px] font-semibold ${state === "late" ? "text-late" : "text-mut"}`}>
          <Icon name="clock" size={14} />
          {clock(t.openedAt!, now)}
        </span>
      </span>
      <span className="flex justify-between text-[13px] leading-[1.6]">
        <b className={`font-semibold ${color}`}>{text}</b>
        {t.waiterId === me.id ? <span className="font-semibold">ကိုယ့်ဟာ</span> : <span className="text-mut">{t.waiterName}</span>}
      </span>
    </button>
  );
}
