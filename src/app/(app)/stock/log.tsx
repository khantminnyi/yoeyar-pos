"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { Offline } from "@/components/offline";
import { Sheet } from "@/components/sheet";
import { useFeedback } from "@/components/toast";
import { useLive } from "@/lib/live";
import { kyat } from "@/lib/my";
import type { Cost, StockMove } from "@/lib/stock";
import { dateOf } from "../days/fmt";
import { MoneyInput } from "../days/money-input";
import { RangePick } from "../days/range-pick";
import { amt, box, card, DayBox, Field, save, sent, today, useSend } from "./shared";

const kinds = { buy: "ဝယ်တာ", use: "ထုတ်သုံးတာ", fix: "ရေတွက်ပြီး ပြင်တာ" };

function Row({ title, sub, right, ask, body }: { title: string; sub: string; right: React.ReactNode; ask: string; body: Record<string, unknown> }) {
  const { confirm } = useFeedback();
  const { busy, send } = useSend();
  return (
    <li className="flex items-center gap-3 py-1.5 leading-[1.8]">
      <span className="min-w-0 flex-1">
        <b className="block break-words">{title}</b>
        <span className="block text-[15px] text-mut">{sub}</span>
      </span>
      <span className="text-right">{right}</span>
      <button
        disabled={busy}
        aria-label="ဖျက်မယ်"
        onClick={async () => {
          if (await confirm({ title: ask, ok: "ဖျက်မယ်" })) send(body);
        }}
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded text-mut"
      >
        <Icon name="trash" size={20} />
      </button>
    </li>
  );
}

// plain: inside one item's own sheet, its name is already the title
export function MoveRow({ m, plain = false }: { m: StockMove; plain?: boolean }) {
  return (
    <Row
      title={plain ? kinds[m.kind] : m.name}
      sub={[dateOf(m.day), m.kind === "fix" && !plain && kinds.fix, m.by].filter(Boolean).join(" · ")}
      right={
        <>
          <b className="num block whitespace-nowrap">
            {amt(m.qty)} {m.unit}
          </b>
          {m.kind === "buy" && <span className="num block text-mut">{kyat(m.cost)}</span>}
        </>
      }
      ask={`${m.name} ${amt(m.qty)} ${m.unit} ${kinds[m.kind]}ကို ဖျက်မလား`}
      body={{ type: "removeStock", id: m.id }}
    />
  );
}

export function Log() {
  const [key, setKey] = useState("today");
  const [adding, setAdding] = useState(false);
  const { data, online } = useLive<{ moves: StockMove[]; costs: Cost[] }>(`/api/stock?v=log&r=${key}`);
  const bought = data?.moves.filter((m) => m.kind === "buy") ?? [];
  const used = data?.moves.filter((m) => m.kind !== "buy") ?? [];
  const costs = data?.costs ?? [];
  const none = <p className="py-2 leading-[1.8] text-mut">ဘာမှ မရှိဘူး</p>;
  const total = (n: number) => (n > 0 ? <b className="num text-lg">{kyat(n)} ကျပ်</b> : null);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3">
      <Offline online={online} />
      <div className="mx-auto max-w-3xl space-y-3">
        <RangePick value={key} onChange={setKey} />
        {data && (
          <>
            <section className={card}>
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-lg leading-[1.8] font-bold">ဝယ်တာ</h2>
                {total(bought.reduce((s, m) => s + m.cost, 0))}
              </div>
              {bought.length ? <ul className="divide-y divide-line">{bought.map((m) => <MoveRow key={m.id} m={m} />)}</ul> : none}
            </section>
            <section className={card}>
              <h2 className="text-lg leading-[1.8] font-bold">ထုတ်သုံးတာ</h2>
              {used.length ? <ul className="divide-y divide-line">{used.map((m) => <MoveRow key={m.id} m={m} />)}</ul> : none}
            </section>
            <section className={card}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg leading-[1.8] font-bold">တခြား စရိတ်</h2>
                {total(costs.reduce((s, c) => s + c.amount, 0))}
              </div>
              <p className="text-[15px] leading-[1.8] text-mut">လစာ၊ ဆိုင်ခ၊ မီတာခ လိုမျိုး</p>
              <ul className="divide-y divide-line">
                {costs.map((c) => (
                  <Row
                    key={c.id}
                    title={c.name}
                    sub={[dateOf(c.day), c.by].filter(Boolean).join(" · ")}
                    right={<b className="num">{kyat(c.amount)}</b>}
                    ask={`${c.name} ${kyat(c.amount)} ကျပ်ကို ဖျက်မလား`}
                    body={{ type: "removeCost", id: c.id }}
                  />
                ))}
              </ul>
              <button onClick={() => setAdding(true)} className="mt-2 flex min-h-12 items-center gap-2 rounded border border-line2 px-4 font-semibold whitespace-nowrap">
                <Icon name="plus" size={20} />
                စရိတ် ထည့်မယ်
              </button>
            </section>
          </>
        )}
      </div>
      {adding && <CostSheet onClose={() => setAdding(false)} />}
    </div>
  );
}

function CostSheet({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [day, setDay] = useState(today);
  const { busy, send } = useSend();
  return (
    <Sheet title="တခြား စရိတ်" onClose={onClose} width={440} high>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          send({ type: "cost", name, amount: Number(amount), day: sent(day) }, onClose);
        }}
      >
        <Field label="ဘာအတွက်လဲ">
          <input autoFocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className={box} />
        </Field>
        <div className="flex flex-wrap gap-2">
          {["လစာ", "ဆိုင်ခ", "မီတာခ", "ရေဖိုး", "ဂက်စ်"].map((x) => (
            <button key={x} type="button" onClick={() => setName(x)} className={`min-h-12 rounded border px-3 font-semibold ${name === x ? "border-ink bg-ink text-white" : "border-line2"}`}>
              {x}
            </button>
          ))}
        </div>
        <Field label="ဘယ်လောက်လဲ (ကျပ်)">
          <MoneyInput value={amount} onChange={setAmount} label="ငွေပမာဏ" />
        </Field>
        <DayBox value={day} onChange={setDay} />
        <button disabled={busy || !name.trim() || !(Number(amount) > 0) || !day} className={save}>
          မှတ်မယ်
        </button>
      </form>
    </Sheet>
  );
}
