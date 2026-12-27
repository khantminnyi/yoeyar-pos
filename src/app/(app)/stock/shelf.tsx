"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { Offline } from "@/components/offline";
import { Sheet } from "@/components/sheet";
import { useFeedback } from "@/components/toast";
import { useLive } from "@/lib/live";
import { kyat } from "@/lib/my";
import type { StockItem, StockMove } from "@/lib/stock";
import { MoneyInput } from "../days/money-input";
import { MoveRow } from "./log";
import { amt, box, card, DayBox, Field, Qty, save, sent, today, useSend } from "./shared";

const units = ["ပိဿာ", "ကျပ်သား", "လီတာ", "ဘူး", "ထုပ်", "အိတ်", "လုံး", "ပုလင်း", "ပုံး"];
type Open = { what: "buy" | "use" | "item"; id: number } | { what: "new" } | null;

const rise = (i: StockItem) => (i.price && i.before ? Math.round((i.price / i.before - 1) * 100) : 0);

export function Shelf() {
  const { data, online } = useLive<{ items: StockItem[] }>("/api/stock?v=list");
  const [open, setOpen] = useState<Open>(null);
  const [find, setFind] = useState("");
  const items = data?.items ?? [];
  const short = items.filter((i) => i.short);
  const dearer = items.filter((i) => rise(i) >= 5).sort((a, b) => rise(b) - rise(a));
  const it = open && "id" in open ? items.find((i) => i.id === open.id) : undefined;
  const close = () => setOpen(null);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3">
      <Offline online={online} />
      <div className="mx-auto max-w-3xl space-y-3">
        {short.length > 0 && (
          <section className={card}>
            <h2 className="text-lg leading-[1.8] font-bold">ဝယ်ဖို့ လိုတာ</h2>
            <ul className="divide-y divide-line">
              {short.map((i) => (
                <li key={i.id} className="flex items-center gap-3 py-1.5">
                  <span className="min-w-0 flex-1 leading-[1.8]">
                    <b className="break-words">{i.name}</b>
                    <span className="block text-[15px] text-alert">
                      {i.left < 0 ? "ဝယ်တာ မမှတ်ရသေးဘူး ထင်တယ်" : i.left === 0 ? "ကုန်နေပြီ" : `${amt(i.left)} ${i.unit}ပဲ ကျန်တော့တယ်`}
                    </span>
                  </span>
                  <button onClick={() => setOpen({ what: "buy", id: i.id })} className="min-h-12 rounded border border-line2 px-4 font-semibold whitespace-nowrap">
                    ဝယ်ပြီးပြီ
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {dearer.length > 0 && (
          <section className={card}>
            <h2 className="text-lg leading-[1.8] font-bold">ဈေးတက်သွားတာ</h2>
            <ul className="divide-y divide-line">
              {dearer.map((i) => (
                <li key={i.id} className="flex flex-wrap items-baseline gap-x-3 py-1 leading-[1.8]">
                  <b className="min-w-0 flex-1 break-words">{i.name}</b>
                  <span className="num text-mut">
                    1 {i.unit} {kyat(i.before!)} → <b className="text-ink">{kyat(i.price!)}</b>
                  </span>
                  <b className="num">+{rise(i)}%</b>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="flex flex-wrap gap-2">
          {(items.length > 8 || find) && <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="ပစ္စည်း ရှာမယ်" className={`${box} !w-auto min-w-48 flex-1`} />}
          <button onClick={() => setOpen({ what: "new" })} className="flex min-h-12 items-center gap-2 rounded border border-line2 bg-white px-4 font-semibold whitespace-nowrap">
            <Icon name="plus" size={20} />
            ပစ္စည်း အသစ်
          </button>
        </div>

        {data && (
          <section className="rounded bg-white px-4 py-1 shadow-[var(--shadow-card)]">
            {items.length === 0 && <p className="p-4 text-center leading-[1.8] text-mut">ပစ္စည်း မရှိသေးဘူး။ ပစ္စည်း အသစ်ကို နှိပ်ပြီး ထည့်ပါ</p>}
            <ul className="divide-y divide-line">
              {items
                .filter((i) => i.name.toLowerCase().includes(find.trim().toLowerCase()))
                .map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                    <button onClick={() => setOpen({ what: "item", id: i.id })} className="min-h-12 w-full text-left leading-[1.8] sm:w-auto sm:flex-1">
                      <b className="block break-words">{i.name}</b>
                      <span className={i.short ? "font-semibold text-alert" : "text-mut"}>
                        <span className="num text-lg font-bold">{amt(i.left)}</span> {i.unit}
                      </span>
                    </button>
                    <button onClick={() => setOpen({ what: "use", id: i.id })} className="flex min-h-12 flex-1 items-center justify-center sm:flex-none gap-1.5 rounded border-2 border-ink px-4 font-bold whitespace-nowrap">
                      <Icon name="minus" size={20} />
                      ထုတ်သုံးတယ်
                    </button>
                    <button onClick={() => setOpen({ what: "buy", id: i.id })} className="flex min-h-12 flex-1 items-center justify-center sm:flex-none gap-1.5 rounded border border-line2 px-4 font-semibold whitespace-nowrap">
                      <Icon name="plus" size={20} />
                      ဝယ်တယ်
                    </button>
                  </li>
                ))}
            </ul>
          </section>
        )}
      </div>

      {open?.what === "new" && <NewSheet onClose={close} />}
      {it && open?.what === "use" && <UseSheet it={it} onClose={close} />}
      {it && open?.what === "buy" && <BuySheet it={it} onClose={close} />}
      {it && open?.what === "item" && <ItemSheet it={it} onClose={close} />}
    </div>
  );
}

function UseSheet({ it, onClose }: { it: StockItem; onClose: () => void }) {
  const [qty, setQty] = useState("1");
  const [day, setDay] = useState(today);
  const { busy, send } = useSend();
  const left = Math.round((it.left - Number(qty)) * 100) / 100;
  return (
    <Sheet title={`${it.name} ထုတ်သုံးတယ်`} onClose={onClose} width={440} high>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          send({ type: "use", id: it.id, qty: Number(qty), day: sent(day) }, onClose);
        }}
      >
        <Qty label="ဘယ်လောက် ထုတ်လဲ" value={qty} onChange={setQty} unit={it.unit} focus />
        {!(it.counted && day < it.counted) && <p className={`leading-[1.8] ${left < 0 ? "text-alert" : "text-mut"}`}>
          {left < 0 ? "ရှိတာထက် ပိုထုတ်နေတယ်။ ဝယ်တာ မှတ်ဖို့ ကျန်နေလား ကြည့်ပါ" : `${amt(left)} ${it.unit} ကျန်မယ်`}
        </p>}
        <DayBox value={day} onChange={setDay} counted={it.counted} />
        <button disabled={busy || !(Number(qty) > 0) || !day} className={save}>
          မှတ်မယ်
        </button>
      </form>
    </Sheet>
  );
}

function BuySheet({ it, onClose }: { it: StockItem; onClose: () => void }) {
  const [qty, setQty] = useState("");
  const [cost, setCost] = useState("");
  const [day, setDay] = useState(today);
  const { busy, send } = useSend();
  const ok = Number(qty) > 0 && Number(cost) > 0;
  return (
    <Sheet title={`${it.name} ဝယ်တယ်`} onClose={onClose} width={440} high>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          send({ type: "buy", id: it.id, qty: Number(qty), cost: Number(cost), day: sent(day) }, onClose);
        }}
      >
        <Qty label="ဘယ်လောက် ဝယ်လဲ" value={qty} onChange={setQty} unit={it.unit} focus />
        <Field label="အားလုံးပေါင်း ဘယ်လောက် ကျလဲ (ကျပ်)">
          <MoneyInput value={cost} onChange={setCost} label="ကုန်ကျငွေ" />
        </Field>
        <p className="leading-[1.8] text-mut">
          {ok && <>1 {it.unit} ကို <b className="num text-ink">{kyat(Math.round(Number(cost) / Number(qty)))}</b> ကျပ်</>}
          {it.price !== null && <> · အရင်တစ်ခါ <span className="num">{kyat(it.price)}</span></>}
        </p>
        <DayBox value={day} onChange={setDay} counted={it.counted} />
        <button disabled={busy || !ok || !day} className={save}>
          မှတ်မယ်
        </button>
      </form>
    </Sheet>
  );
}

function UnitPick({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <Field label="ဘာနဲ့ ရေတွက်လဲ">
        <input value={value} maxLength={20} onChange={(e) => onChange(e.target.value)} className={box} />
      </Field>
      <div className="mt-2 flex flex-wrap gap-2">
        {units.map((u) => (
          <button key={u} type="button" onClick={() => onChange(u)} className={`min-h-12 rounded border px-3 font-semibold ${value === u ? "border-ink bg-ink text-white" : "border-line2"}`}>
            {u}
          </button>
        ))}
      </div>
    </div>
  );
}

function NewSheet({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("");
  const [left, setLeft] = useState("");
  const [low, setLow] = useState("");
  const { busy, send } = useSend();
  return (
    <Sheet title="ပစ္စည်း အသစ်" onClose={onClose} width={480} high>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          send({ type: "stockItem", name, unit, left: Number(left), low: Number(low) }, onClose);
        }}
      >
        <Field label="နာမည်">
          <input autoFocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className={box} />
        </Field>
        <UnitPick value={unit} onChange={setUnit} />
        <Qty label="အခု ဘယ်လောက် ရှိလဲ" value={left} onChange={setLeft} unit={unit} />
        <Qty label="ဘယ်လောက် ကျန်ရင် ဝယ်ရမလဲ" value={low} onChange={setLow} unit={unit} />
        <button disabled={busy || !name.trim() || !unit.trim()} className={save}>
          ထည့်မယ်
        </button>
      </form>
    </Sheet>
  );
}

function ItemSheet({ it, onClose }: { it: StockItem; onClose: () => void }) {
  const { data } = useLive<{ moves: StockMove[] }>(`/api/stock?v=item&id=${it.id}`);
  const { confirm } = useFeedback();
  const [name, setName] = useState(it.name);
  const [unit, setUnit] = useState(it.unit);
  const [low, setLow] = useState(it.low ? String(it.low) : "");
  const [real, setReal] = useState("");
  const { busy, send } = useSend();
  const same = name.trim() === it.name && unit.trim() === it.unit && Number(low) === it.low;

  return (
    <Sheet title={it.name} onClose={onClose} width={560} high>
      <div className="space-y-6">
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            send({ type: "count", id: it.id, left: Number(real) }, () => setReal(""));
          }}
        >
          <p className="leading-[1.8]">
            စာရင်းထဲမှာ <b className="num">{amt(it.left)}</b> {it.unit} ကျန်တယ်
          </p>
          <Qty label="တကယ် ရေကြည့်တော့ ဘယ်လောက်လဲ" value={real} onChange={setReal} unit={it.unit} />
          <button disabled={busy || real === ""} className="min-h-12 rounded border border-line2 px-4 font-semibold disabled:opacity-40">
            ရေတွက်တာနဲ့ ပြင်မယ်
          </button>
        </form>

        {data && data.moves.length > 0 && (
          <div>
            <h3 className="text-lg leading-[1.8] font-bold">အဝယ်၊ အသုံး</h3>
            <ul className="divide-y divide-line">
              {data.moves.map((m) => (
                <MoveRow key={m.id} m={m} plain />
              ))}
            </ul>
          </div>
        )}

        <form
          className="space-y-4 border-t border-line pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            send({ type: "editItem", id: it.id, name, unit, low: Number(low) });
          }}
        >
          <Field label="နာမည်">
            <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className={box} />
          </Field>
          {data?.moves.every((m) => m.kind === "fix") && <UnitPick value={unit} onChange={setUnit} />}
          <Qty label="ဘယ်လောက် ကျန်ရင် ဝယ်ရမလဲ" value={low} onChange={setLow} unit={unit} />
          <button disabled={busy || same || !name.trim() || !unit.trim()} className={save}>
            သိမ်းမယ်
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              if (await confirm({ title: `${it.name} ကို စာရင်းထဲက ဖြုတ်မလား`, ok: "ဖြုတ်မယ်" })) send({ type: "hideItem", id: it.id }, onClose);
            }}
            className="min-h-12 w-full rounded border border-line2 px-4 font-semibold text-alert"
          >
            စာရင်းထဲက ဖြုတ်မယ်
          </button>
        </form>
      </div>
    </Sheet>
  );
}
