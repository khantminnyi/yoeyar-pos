"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { Offline } from "@/components/offline";
import { TableBadge } from "@/components/ready-column";
import { Sheet } from "@/components/sheet";
import { useFeedback } from "@/components/toast";
import type { missed, OpenTab, Summary } from "@/lib/days";
import { act, useLive } from "@/lib/live";
import { kyat, tableName } from "@/lib/my";
import { dateOf, dayError, overShort, timeOf } from "./fmt";
import { MoneyInput } from "./money-input";

type Missed = NonNullable<ReturnType<typeof missed>>;
type Today = Summary & { open: OpenTab[]; lastCount: number | null; missed: Missed | null; isOwner: boolean; log: { n: number; offN: number; offSum: number } | null };

const post = (body: Record<string, unknown>) => act(body, "/api/days");
const DAY = 86400_000;
const notes = [10000, 5000, 1000, 500, 200, 100, 50];

export function Drawer({ onLog }: { onLog: (start: number) => void }) {
  const { data, online } = useLive<Today>("/api/days?v=today");
  const { toast, confirm } = useFeedback();
  const [draft, setDraft] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  // which day the close sheet is counting: today, or one nobody closed
  const [closing, setClosing] = useState<"today" | "missed" | null>(null);
  // hidden for this sitting only, it comes back on the next one
  const [skipped, setSkipped] = useState(() => (typeof window === "undefined" ? null : sessionStorage.getItem("days-skip")));
  const page = useRef<HTMLDivElement>(null);

  if (!data) return <div className="min-h-0 flex-1 p-8 text-center text-mut">{online ? "" : <Offline online={online} />}</div>;

  const closed = data.day?.closedAt != null;
  const opening = data.day?.openingCash ?? null;
  // most mornings the float is whatever was left in the drawer, so that's already filled in
  const shownFloat = draft ?? String(opening ?? data.lastCount ?? "");
  const floatChanged = shownFloat !== "" && Number(shownFloat) !== opening;
  const missedDay = data.missed && String(data.missed.start) !== skipped ? data.missed : null;
  const missedName = (m: Missed) => (m.start === data.start - DAY ? "မနေ့က" : dateOf(m.start));

  function skip(start: number) {
    sessionStorage.setItem("days-skip", String(start));
    setSkipped(String(start));
  }

  async function saveFloat() {
    // the float goes into the drawer, after that last night's count can't be done any more
    if (data?.missed && !data.missed.touched && opening === null) {
      const sure = await confirm({
        title: `${missedName(data.missed)} စာရင်း မပိတ်ရသေးဘူး`,
        body: "စဖွင့်တဲ့ ငွေ မှတ်လိုက်ရင် အဲဒီနေ့အတွက် ငွေရေလို့ မရတော့ဘူး။",
        ok: "မှတ်မယ်",
        icon: "alert",
      });
      if (!sure) return;
    }
    try {
      await post({ type: "opening", cash: Number(shownFloat) });
      setDraft(null);
      toast("မှတ်ပြီးပြီ");
    } catch (e) {
      toast(dayError(e), { kind: "alert" });
    }
  }

  async function removeMove(id: number, note: string) {
    const sure = await confirm({ title: `"${note}" ကို ဖယ်မလား`, body: "အံဆွဲငွေထဲ မပေါင်းတော့ဘူး။ စာရင်းထဲမှာတော့ ဖယ်ပြီးလို့ ပြနေမယ်။", ok: "ဖယ်မယ်", danger: true, icon: "trash" });
    if (!sure) return;
    try {
      await post({ type: "removeMove", id });
    } catch (e) {
      toast(dayError(e), { kind: "alert" });
    }
  }

  return (
    <div ref={page} className="min-h-0 flex-1 overflow-y-auto p-3">
      <Offline online={online} />
      <div className="mx-auto max-w-3xl space-y-3">
        {missedDay && (
          <section className="rounded border-2 border-alert bg-white p-4">
            <h2 className="flex items-center gap-2 text-lg font-bold text-alert">
              <Icon name="alert" size={22} className="shrink-0" />
              {missedName(missedDay)}{missedDay.start === data.start - DAY && ` (${dateOf(missedDay.start)})`} ကို ပိတ်ဖို့ မေ့သွားတယ်
            </h2>
            <p className="mt-1">
              {missedDay.touched
                ? "ဒီနေ့ အံဆွဲထဲ ငွေဝင်ငွေထွက် ရှိသွားပြီမို့ အဲဒီနေ့အတွက် ငွေရေလို့ မရတော့ဘူး။"
                : "အံဆွဲကို မထိခင် အခု ငွေရေပြီး ပိတ်လိုက်ပါ။ ပြီးမှ ဒီနေ့ စဖွင့်တဲ့ ငွေ မှတ်ပါ။"}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {!missedDay.touched && (
                <button
                  onClick={() => setClosing("missed")}
                  className="flex min-h-12 items-center gap-2 rounded bg-brand px-5 font-bold whitespace-nowrap text-white transition-transform active:scale-[0.98]"
                >
                  <Icon name="cash" size={20} />
                  အခု ငွေရေမယ်
                </button>
              )}
              <button onClick={() => skip(missedDay.start)} className="min-h-12 rounded border border-line2 bg-white px-4 font-semibold whitespace-nowrap">
                ကျော်မယ်
              </button>
            </div>
          </section>
        )}

        {closed && <ClosedCard data={data} />}

        {data.log && data.log.n > 0 && (
          <button
            onClick={() => onLog(data.start)}
            className="flex min-h-14 w-full items-center gap-3 rounded border border-line2 bg-white px-4 py-2 text-left transition-transform active:scale-[0.99]"
          >
            <Icon name="note" size={22} />
            <span className="min-w-0 flex-1 font-semibold">
              ပြင်ထားတာ <span className="num">{data.log.n}</span> ခု
              {data.log.offN > 0 && (
                <span className="font-normal text-mut">
                  {" "}
                  · ဘီလ်ကနေ ဖယ်တာ <span className="num">{data.log.offN}</span> ခု <span className="num">{kyat(data.log.offSum)}</span> ကျပ်
                </span>
              )}
            </span>
            <Icon name="up" size={18} className="rotate-90 text-faint" />
          </button>
        )}

        <section className="rounded bg-white p-4 shadow-[var(--shadow-card)]">
          <h2 className="mb-2 text-lg font-bold">မနက် စဖွင့်တဲ့ ငွေ</h2>
          {closed ? (
            <p className="num text-2xl font-bold">{kyat(opening ?? 0)} ကျပ်</p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-48 max-w-full">
                <MoneyInput value={shownFloat} onChange={setDraft} label="စဖွင့်တဲ့ ငွေ" />
              </div>
              <button
                onClick={saveFloat}
                disabled={!floatChanged}
                className="min-h-12 rounded bg-brand px-5 font-bold whitespace-nowrap text-white transition-transform active:scale-[0.98] disabled:opacity-40"
              >
                မှတ်မယ်
              </button>
              {opening !== null && data.isOwner && data.day?.openingBy && <p className="text-[14px] text-mut">{data.day.openingBy} မှတ်တာ</p>}
              {opening === null && (
                <p className="text-[14px] font-semibold text-alert">
                  ဒီနေ့ မမှတ်ထားသေးဘူး
                  {data.lastCount !== null && (
                    <span className="font-normal text-mut">
                      {" "}
                      · ပိတ်တုန်းက ရေတွက်တာ <span className="num">{kyat(data.lastCount)}</span>
                    </span>
                  )}
                </p>
              )}
            </div>
          )}
        </section>

        <section className="rounded bg-white p-4 shadow-[var(--shadow-card)]">
          <h2 className="mb-2 text-lg font-bold">ဒီနေ့ ရောင်းရငွေ</h2>
          <p className="num text-3xl font-bold">
            {kyat(data.total)} <span className="text-lg">ကျပ်</span> <span className="text-base font-semibold text-mut">· ဘီလ် {data.bills.length} ခု</span>
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {data.methods.map((m) => (
              <div key={m.name} className="rounded border border-line px-3 py-1.5">
                <p className="text-[14px] text-mut">
                  {m.name || "မမှတ်ထားဘူး"} · <span className="num">{m.n}</span> ခု
                </p>
                <p className="num text-lg font-bold">{kyat(m.sum)}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded bg-white p-4 shadow-[var(--shadow-card)]">
          <h2 className="mb-2 text-lg font-bold">အံဆွဲထဲမှာ ရှိသင့်တဲ့ ငွေသား</h2>
          <dl className="num space-y-0.5">
            <Sum label="စဖွင့်တဲ့ ငွေ" value={opening ?? 0} />
            <Sum label="ငွေသားနဲ့ ရှင်းတာ" value={data.cashBills} sign="+" />
            <Sum label="အံဆွဲထဲ ထည့်တာ" value={data.ins} sign="+" />
            <Sum label="အံဆွဲထဲက ထုတ်သုံးတာ" value={data.outs} sign="-" />
          </dl>
          <p className="num mt-2 flex items-baseline justify-between border-t-2 border-ink pt-2 text-2xl font-bold">
            <span className="text-lg">စုစုပေါင်း</span>
            <span>{kyat(data.expected)} ကျပ်</span>
          </p>
        </section>

        <section className="rounded bg-white p-4 shadow-[var(--shadow-card)]">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">အံဆွဲထဲ ထည့် / ထုတ်</h2>
            {!closed && (
              <button
                onClick={() => setAdding(true)}
                className="flex min-h-12 items-center gap-1.5 rounded border border-line2 px-4 font-semibold whitespace-nowrap"
              >
                <Icon name="plus" size={20} />
                မှတ်မယ်
              </button>
            )}
          </div>
          {data.moves.length === 0 && <p className="text-mut">မရှိသေးဘူး</p>}
          <ul className="divide-y divide-line">
            {data.moves.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-x-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className={`font-semibold break-words ${m.removedAt ? "text-faint line-through" : ""}`}>{m.note}</p>
                  <p className="text-[14px] text-mut">
                    <span className="num">{timeOf(m.at)}</span>
                    {m.by && ` · ${m.by}`}
                    {m.removedAt && ` · ဖယ်ပြီး${m.removedBy ? ` (${m.removedBy})` : ""}`}
                  </p>
                </div>
                <p className={`num text-lg font-bold ${m.removedAt ? "text-faint line-through" : ""}`}>
                  {m.out ? "ထုတ်" : "ထည့်"} {kyat(m.amount)}
                </p>
                {!closed && !m.removedAt && (
                  <button
                    onClick={() => removeMove(m.id, m.note)}
                    aria-label="ဖယ်မယ်"
                    className="flex h-12 w-12 items-center justify-center rounded border border-line2"
                  >
                    <Icon name="trash" size={20} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>

        {!closed && (
          <button
            onClick={() => setClosing("today")}
            className="flex min-h-14 w-full items-center justify-center gap-2 rounded bg-brand text-lg font-bold whitespace-nowrap text-white transition-transform active:scale-[0.98]"
          >
            <Icon name="cash" size={22} />
            ဒီနေ့ ပိတ်မယ်
          </button>
        )}
      </div>

      {adding && <MoveSheet onClose={() => setAdding(false)} />}
      {closing && (
        <CloseSheet
          day={
            closing === "missed" && data.missed
              ? { start: data.missed.start, title: `${missedName(data.missed)} စာရင်း ပိတ်မယ်`, expected: data.missed.expected, opening: data.missed.openingCash, open: [] }
              : { start: data.start, title: "ဒီနေ့ ပိတ်မယ်", expected: data.expected, opening, open: data.open }
          }
          onClose={() => setClosing(null)}
          onClosed={() => page.current?.scrollTo(0, 0)}
        />
      )}
    </div>
  );
}

function Sum({ label, value, sign }: { label: string; value: number; sign?: "+" | "-" }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-mut">{label}</dt>
      <dd className="font-semibold">
        {sign} {kyat(value)}
      </dd>
    </div>
  );
}

function ClosedCard({ data }: { data: Today }) {
  const day = data.day!;
  const off = data.overShort ?? 0;
  return (
    <section className="rounded border-2 border-ink bg-white p-4">
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <Icon name="check" size={22} />
        ဒီနေ့ ပိတ်ပြီးပြီ
        <span className="num text-[14px] font-normal text-mut">
          {day.closedAt && timeOf(day.closedAt)} · {day.closedBy}
        </span>
      </h2>
      <p className="mt-1">
        ရေတွက်တာ <b className="num">{kyat(day.countedCash ?? 0)}</b> · ရှိသင့်တာ <b className="num">{kyat(day.expectedCash ?? 0)}</b>
      </p>
      <p className={`text-lg font-bold ${off < 0 ? "text-alert" : ""}`}>
        {off === 0 ? overShort(0) : `${kyat(Math.abs(off))} ကျပ် ${overShort(off)}`}
      </p>
      {day.note && <p className="mt-1 text-mut">{day.note}</p>}
      {data.changedSince !== 0 && (
        <p className="mt-2 rounded bg-alert px-3 py-2 font-semibold text-white">
          ရေတွက်ပြီးမှ ငွေသား {kyat(Math.abs(data.changedSince))} ကျပ် {data.changedSince > 0 ? "ထပ်ဝင်လာတယ်" : "ထွက်သွားတယ်"}။ အံဆွဲကို ပြန်ရေပါ
        </p>
      )}
      {data.isOwner && <ReopenButton start={data.start} />}
    </section>
  );
}

export function ReopenButton({ start, after }: { start: number; after?: () => void }) {
  const { toast, confirm } = useFeedback();
  async function reopen() {
    const sure = await confirm({ title: "ဒီနေ့ကို ပြန်ဖွင့်မလား", body: "ရေတွက်ထားတာ ပျက်သွားမယ်။ ပြန်ပိတ်ရမယ်။", ok: "ပြန်ဖွင့်မယ်", icon: "undo" });
    if (!sure) return;
    try {
      await post({ type: "reopen", start });
      toast("ပြန်ဖွင့်ပြီးပြီ", { kind: "info" });
      after?.();
    } catch (e) {
      toast(dayError(e), { kind: "alert" });
    }
  }
  return (
    <button onClick={reopen} className="mt-3 flex min-h-12 items-center gap-2 rounded border border-line2 px-4 font-semibold whitespace-nowrap">
      <Icon name="undo" size={20} />
      ပြန်ဖွင့်မယ်
    </button>
  );
}

function MoveSheet({ onClose }: { onClose: () => void }) {
  const { toast } = useFeedback();
  const [out, setOut] = useState(true);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const ready = Number(amount) > 0 && note.trim() !== "";

  async function save() {
    if (!ready || busy) return;
    setBusy(true);
    try {
      await post({ type: "addMove", amount: Number(amount), out, note });
      toast("မှတ်ပြီးပြီ");
      onClose();
    } catch (e) {
      toast(dayError(e), { kind: "alert" });
      setBusy(false);
    }
  }

  return (
    <Sheet title="အံဆွဲထဲ ထည့် / ထုတ်" onClose={onClose} width={480}>
      <div className="grid grid-cols-2 gap-2">
        {[true, false].map((o) => (
          <button
            key={String(o)}
            onClick={() => setOut(o)}
            className={`min-h-12 rounded border font-bold whitespace-nowrap ${out === o ? "border-ink bg-ink text-white" : "border-line2"}`}
          >
            {o ? "ထုတ်သုံးတာ" : "ထည့်တာ"}
          </button>
        ))}
      </div>
      <p className="mt-4 mb-1 font-semibold text-mut">ဘယ်လောက်လဲ</p>
      <MoneyInput value={amount} onChange={setAmount} label="ငွေပမာဏ" />
      <p className="mt-4 mb-1 font-semibold text-mut">ဘာအတွက်လဲ</p>
      <input
        value={note}
        maxLength={80}
        onChange={(e) => setNote(e.target.value)}
        placeholder="ဥပမာ ရေခဲ၊ ဈေးဖိုး"
        className="min-h-12 w-full rounded border border-line2 px-3 text-lg"
      />
      <button
        onClick={save}
        disabled={!ready || busy}
        className="mt-5 min-h-14 w-full rounded bg-brand text-lg font-bold whitespace-nowrap text-white transition-transform active:scale-[0.98] disabled:opacity-40"
      >
        မှတ်မယ်
      </button>
    </Sheet>
  );
}

// the close button is at the bottom of the page and the result lands at the top, so onClosed brings them up there
type Closing = { start: number; title: string; expected: number; opening: number | null; open: OpenTab[] };

function CloseSheet({ day: data, onClose, onClosed }: { day: Closing; onClose: () => void; onClosed: () => void }) {
  const { toast, confirm } = useFeedback();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [helper, setHelper] = useState(false);
  const [busy, setBusy] = useState(false);
  const counted = amount === "" ? null : Number(amount);

  function count(n: number, much: number) {
    const next = { ...counts, [n]: Math.max(0, much) };
    setCounts(next);
    setAmount(String(notes.reduce((s, v) => s + v * (next[v] ?? 0), 0)));
  }

  async function close() {
    if (counted === null || busy) return;
    if (data.open.length > 0) {
      const sure = await confirm({
        title: `စားပွဲ ${data.open.length} လုံး ငွေမရှင်းရသေးဘူး`,
        body: "ဆက်ပိတ်လို့ရတယ်။ နောက်မှ ရှင်းတဲ့ ငွေက ဒီနေ့ထဲမှာပဲ ဝင်မယ်၊ ရေတွက်ထားတာနဲ့ ကွာသွားမယ်။",
        ok: "ဆက်ပိတ်မယ်",
        icon: "alert",
      });
      if (!sure) return;
    }
    setBusy(true);
    try {
      const r = await post({ type: "close", start: data.start, counted, note }) as { overShort: number };
      toast(r.overShort === 0 ? overShort(0) : `${kyat(Math.abs(r.overShort))} ကျပ် ${overShort(r.overShort)}`, { kind: r.overShort === 0 ? "ok" : "info" });
      onClose();
      onClosed();
    } catch (e) {
      toast(dayError(e), { kind: "alert" });
      setBusy(false);
    }
  }

  return (
    <Sheet title={data.title} onClose={onClose} width={560}>
      {data.open.length > 0 && (
        <div className="mb-4 rounded bg-alert p-3">
          <p className="font-semibold text-white">
            ဒီစားပွဲတွေ ငွေမရှင်းရသေးဘူး · <span className="num">{data.open.length}</span> လုံး
          </p>
          <ul className="mt-2 grid grid-cols-2 gap-1.5">
            {data.open.map((t) => (
              <li key={t.id}>
                <Link href={`/tab/${t.id}`} className="flex min-h-12 items-center gap-2 rounded bg-white pr-2" aria-label={tableName(t.label, t.kind)}>
                  <TableBadge label={t.label} kind={t.kind} />
                  <b className="num flex-1 text-right">{kyat(t.total)}</b>
                  <Icon name="up" size={18} className="rotate-90 text-faint" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {data.opening === null && (
        <p className="mb-4 rounded bg-alert px-3 py-2 font-semibold text-white">မနက် စဖွင့်တဲ့ ငွေ မမှတ်ထားသေးဘူး။ အဲဒါ အရင်မှတ်မှ အပိုအလို မှန်မယ်</p>
      )}

      <p className="mb-1 font-semibold text-mut">အံဆွဲထဲ ငွေသား ဘယ်လောက် ရှိလဲ</p>
      <MoneyInput value={amount} onChange={setAmount} label="ရေတွက်ထားတဲ့ ငွေ" />
      <button onClick={() => setHelper(!helper)} className="mt-2 min-h-12 rounded border border-line2 px-4 font-semibold whitespace-nowrap">
        {helper ? "အရွက်လိုက် ရေတာ ဖျောက်မယ်" : "အရွက်လိုက် ရေမယ်"}
      </button>
      {helper && (
        <ul className="mt-2 divide-y divide-line">
          {notes.map((n) => (
            <li key={n} className="flex items-center gap-2 py-1">
              <span className="num w-16 text-lg font-bold">{kyat(n)}</span>
              <button onClick={() => count(n, (counts[n] ?? 0) - 1)} aria-label="လျှော့မယ်" className="flex h-12 w-12 items-center justify-center rounded border border-line2">
                <Icon name="minus" size={20} />
              </button>
              <input
                inputMode="numeric"
                value={counts[n] || ""}
                placeholder="0"
                aria-label={`${kyat(n)} အရွက်`}
                onChange={(e) => count(n, Number(e.target.value.replace(/\D/g, "").slice(0, 4)))}
                className="num min-h-12 w-14 min-w-0 rounded border border-line2 text-center text-lg font-bold"
              />
              <button onClick={() => count(n, (counts[n] ?? 0) + 1)} aria-label="တိုးမယ်" className="flex h-12 w-12 items-center justify-center rounded border border-line2">
                <Icon name="plus" size={20} />
              </button>
              <span className="num ml-auto text-mut">{kyat(n * (counts[n] ?? 0))}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 rounded bg-canvas p-3">
        <p>
          ရှိသင့်တာ <b className="num">{kyat(data.expected)}</b> ကျပ်
        </p>
        {counted !== null && (
          <p className={`text-lg font-bold ${counted < data.expected ? "text-alert" : ""}`}>
            {counted === data.expected ? overShort(0) : `${kyat(Math.abs(counted - data.expected))} ကျပ် ${overShort(counted - data.expected)}`}
          </p>
        )}
      </div>

      <p className="mt-4 mb-1 font-semibold text-mut">မှတ်ချက် (မရေးလည်းရတယ်)</p>
      <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} className="min-h-12 w-full rounded border border-line2 px-3 text-lg" />

      <button
        onClick={close}
        disabled={counted === null || busy}
        className="mt-5 min-h-14 w-full rounded bg-brand text-lg font-bold whitespace-nowrap text-white transition-transform active:scale-[0.98] disabled:opacity-40"
      >
        စာရင်း ပိတ်မယ်
      </button>
    </Sheet>
  );
}
