"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { Chips } from "@/components/chips";
import { Icon } from "@/components/icons";
import { useMe } from "@/components/me";
import { Offline } from "@/components/offline";
import { Sheet } from "@/components/sheet";
import { chime, unlockSound } from "@/lib/chime";
import { act, toLogin, useLive, useNow } from "@/lib/live";
import { clock, LATE, minutes, tableName } from "@/lib/my";
import type { CancelAsk, KitchenTicket, Line, Menu } from "@/lib/views";

type Kitchen = { tickets: KitchenTicket[]; recent: Line[]; cancels: CancelAsk[]; soldOut: { id: number; name: string }[] };

export default function KitchenPage() {
  return (
    <Suspense>
      <KitchenScreen />
    </Suspense>
  );
}

function KitchenScreen() {
  const me = useMe();
  const q = useSearchParams();
  const station = me.role === "food" || me.role === "drink" ? me.role : q.get("s") === "drink" ? "drink" : "food";
  const { data, online } = useLive<Kitchen>(`/api/view?v=kitchen&station=${station}`);
  const now = useNow();
  const [byItem, setByItem] = useState(station === "drink");
  const [soldOutOpen, setSoldOutOpen] = useState(false);
  const [sound, setSound] = useState(false);

  // chime when new lines or cancel requests turn up
  const seen = useRef<{ lines: Set<string>; cancels: Set<number> } | null>(null);
  useEffect(() => {
    if (!data) return;
    const lines = new Set(data.tickets.flatMap((t) => t.lines.map((l) => l.id)));
    const cancels = new Set(data.cancels.map((c) => c.id));
    if (seen.current) {
      if ([...cancels].some((c) => !seen.current!.cancels.has(c))) chime("alert");
      else if ([...lines].some((l) => !seen.current!.lines.has(l))) chime("new");
    }
    seen.current = { lines, cancels };
  }, [data]);

  const waiting = data?.tickets.reduce((s, t) => s + t.lines.reduce((x, l) => x + l.qty, 0), 0) ?? 0;

  return (
    <main
      className="flex h-full flex-col"
      onPointerDown={() => {
        if (!sound) {
          unlockSound();
          setSound(true);
        }
      }}
    >
      <Offline online={online} />
      <header className="flex items-center gap-4 border-b border-line bg-white px-4 py-2">
        <h1 className="text-xl font-bold">{station === "food" ? "မီးဖိုချောင်" : "လက်ဖက်ရည် ကောင်တာ"}</h1>
        <span className="num rounded-sm bg-wait px-2 text-[14px] font-bold text-white">{waiting} ခု စောင့်နေ</span>
        <div className="flex-1" />
        {!sound && (
          <span className="flex items-center gap-1 text-[13px] text-mut">
            <Icon name="bell" size={15} />
            အသံဖွင့်ဖို့ တစ်ချက်နှိပ်ပါ
          </span>
        )}
        <div className="grid grid-cols-2 overflow-hidden rounded border border-line2">
          <ViewBtn on={!byItem} onClick={() => setByItem(false)} icon="list">
            စားပွဲအလိုက်
          </ViewBtn>
          <ViewBtn on={byItem} onClick={() => setByItem(true)} icon="layers">
            အမယ်အလိုက်
          </ViewBtn>
        </div>
        <button onClick={() => setSoldOutOpen(true)} className="flex items-center gap-1.5 rounded border border-line2 px-3 py-0.5 font-semibold">
          <Icon name="ban" size={16} />
          ကုန်ပြီ
          {data && data.soldOut.length > 0 && <span className="num rounded bg-ink px-1.5 text-white">{data.soldOut.length}</span>}
        </button>
        <button
          onClick={async () => {
            await fetch("/api/logout", { method: "POST" });
            toLogin();
          }}
          className="flex items-center gap-1.5 text-[14px] font-semibold text-mut"
        >
          <Icon name="user" size={16} />
          {me.name}
        </button>
      </header>

      {data && data.cancels.length > 0 && (
        <div className="space-y-1.5 border-b border-[#f3c4bf] bg-cancel-light px-4 py-2">
          {data.cancels.map((c) => (
            <CancelRow key={c.id} c={c} />
          ))}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {data && data.tickets.length === 0 && <p className="py-20 text-center text-lg text-mut">အော်ဒါ မရှိသေးဘူး</p>}
        {data && !byItem && (
          <div className="grid grid-cols-4 items-start gap-2.5">
            {data.tickets.map((t) => (
              <Ticket key={`${t.tabId}:${t.round}`} t={t} now={now} />
            ))}
          </div>
        )}
        {data && byItem && <ByItem tickets={data.tickets} now={now} />}
      </div>

      {data && data.recent.length > 0 && <Recent lines={data.recent} />}
      {soldOutOpen && <SoldOut station={station} onClose={() => setSoldOutOpen(false)} />}
    </main>
  );
}

function ViewBtn({ on, onClick, icon, children }: { on: boolean; onClick: () => void; icon: "list" | "layers"; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 px-3 py-0.5 text-[14px] font-semibold ${on ? "bg-brand-light text-brand-dark" : "text-mut"}`}
    >
      <Icon name={icon} size={16} />
      {children}
    </button>
  );
}

function CancelRow({ c }: { c: CancelAsk }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function decide(accept: boolean) {
    setBusy(true);
    setFailed(false);
    try {
      await act({ type: "decideCancel", cancelId: c.id, accept });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex items-center gap-3 rounded border border-[#f0b8b2] bg-white px-3 py-1.5">
      <Icon name="bell" size={20} className="animate-pulse text-cancel" />
      <span className="font-bold">{tableName(c.tableLabel, c.tableKind)}</span>
      <span className="min-w-0 flex-1">
        <span className="font-semibold text-cancel">
          {c.name} ×{c.qty} ဖျက်ချင်တယ်
          {failed && " · မရဘူး၊ ပြန်နှိပ်ပါ"}
        </span>
        {c.askedBy && <span className="text-[13px] text-mut"> · {c.askedBy}</span>}
        <Chips options={c.options} note={c.note} parcel={c.parcel} />
      </span>
      <button
        disabled={busy}
        onClick={() => decide(false)}
        className="rounded border border-line2 px-3 py-1.5 font-semibold disabled:opacity-50"
      >
        လုပ်ပြီးသား
      </button>
      <button
        disabled={busy}
        onClick={() => decide(true)}
        className="flex items-center gap-1.5 rounded bg-cancel px-4 py-1.5 font-bold text-white disabled:opacity-50"
      >
        <Icon name="check" size={18} />
        ဖျက်လိုက်ပြီ
      </button>
    </div>
  );
}

function useReady() {
  const [busy, setBusy] = useState<Set<string>>(new Set());
  async function ready(ids: string[]) {
    setBusy((b) => new Set([...b, ...ids]));
    try {
      for (const id of ids) await act({ type: "ready", lineId: id });
    } finally {
      setBusy((b) => new Set([...b].filter((x) => !ids.includes(x))));
    }
  }
  return { busy, ready };
}

function Ticket({ t, now }: { t: KitchenTicket; now: number }) {
  const { busy, ready } = useReady();
  const mins = minutes(t.sentAt, now);
  const late = mins >= LATE.kitchen;
  return (
    <div className={`overflow-hidden rounded border bg-white ${late ? "border-late" : "border-line"}`}>
      <div className={`flex items-baseline justify-between px-3 py-1.5 ${late ? "bg-late-light" : "bg-canvas"}`}>
        <span className="text-xl font-bold">{tableName(t.tableLabel, t.tableKind)}</span>
        <span className={`num flex items-center gap-1 font-bold ${late ? "text-late" : "text-mut"}`}>
          <Icon name="clock" size={15} />
          {clock(t.sentAt, now)}
        </span>
      </div>
      <div className="flex justify-between px-3 text-[13px] text-mut">
        <span>{t.waiterName}</span>
        {t.round > 1 && <span>ထပ်မှာ</span>}
      </div>
      {t.tabNote && <p className="mx-3 mt-1 rounded-sm bg-note-light px-2 text-[14px] font-semibold text-note">{t.tabNote}</p>}
      <div className="mt-1">
        {t.lines.map((l) => (
          <button
            key={l.id}
            disabled={busy.has(l.id)}
            onClick={() => ready([l.id])}
            className="grid w-full grid-cols-[34px_1fr_40px] items-center gap-2 border-t border-line px-3 py-2 text-left active:bg-brand-light disabled:opacity-40"
          >
            <span className="num text-xl font-bold">{l.qty}</span>
            <span className="min-w-0">
              <span className="block text-[17px] leading-[1.7] font-semibold">{l.name}</span>
              <Chips options={l.options} note={l.note} parcel={l.parcel} big />
              {l.pendingCancel > 0 && (
                <span className="mt-0.5 flex items-center gap-1 text-[13px] font-semibold text-cancel">
                  <Icon name="bell" size={14} />
                  {l.pendingCancel} ခု ဖျက်ချင်တယ်
                </span>
              )}
            </span>
            <span className="flex h-10 w-10 items-center justify-center rounded border-[1.5px] border-ready text-ready">
              <Icon name="check" size={22} />
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

// same item, same options, same remark counts as one pile
function ByItem({ tickets, now }: { tickets: KitchenTicket[]; now: number }) {
  const { busy, ready } = useReady();
  const piles = new Map<string, { sample: Line; parts: { line: Line; t: KitchenTicket }[] }>();
  for (const t of tickets) {
    for (const l of t.lines) {
      const key = `${l.itemId}|${l.options.map((o) => o.name).sort().join(",")}|${l.note ?? ""}|${l.parcel ? "p" : ""}`;
      const p = piles.get(key) ?? { sample: l, parts: [] };
      p.parts.push({ line: l, t });
      piles.set(key, p);
    }
  }
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {[...piles.values()].map((p) => {
        const total = p.parts.reduce((s, x) => s + x.line.qty, 0);
        const oldest = Math.min(...p.parts.map((x) => x.line.createdAt));
        const late = minutes(oldest, now) >= LATE.kitchen;
        return (
          <div key={p.sample.id} className={`rounded border bg-white p-3 ${late ? "border-late" : "border-line"}`}>
            <div className="flex items-start gap-3">
              <span className="num min-w-12 rounded bg-ink px-2 text-center text-2xl leading-[1.7] font-bold text-white">{total}</span>
              <div className="min-w-0 flex-1">
                <p className="text-lg leading-[1.7] font-bold">{p.sample.name}</p>
                <Chips options={p.sample.options} note={p.sample.note} parcel={p.sample.parcel} big />
              </div>
              <span className={`num flex items-center gap-1 text-[14px] font-semibold ${late ? "text-late" : "text-mut"}`}>
                <Icon name="clock" size={14} />
                {clock(oldest, now)}
              </span>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {p.parts.map(({ line, t }) => (
                <button
                  key={line.id}
                  disabled={busy.has(line.id)}
                  onClick={() => ready([line.id])}
                  className="flex items-center gap-1.5 rounded border-[1.5px] border-ready px-2.5 py-1 font-semibold text-ready active:bg-brand-light disabled:opacity-40"
                >
                  <Icon name="check" size={16} />
                  {tableName(t.tableLabel, t.tableKind)}
                  <span className="num text-ink">×{line.qty}</span>
                </button>
              ))}
              {p.parts.length > 1 && (
                <button
                  onClick={() => ready(p.parts.map((x) => x.line.id))}
                  className="ml-auto flex items-center gap-1.5 rounded bg-ready px-3 py-1 font-bold text-white"
                >
                  <Icon name="checks" size={16} />
                  အကုန်ရပြီ
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Recent({ lines }: { lines: Line[] }) {
  return (
    <div className="flex items-center gap-2 overflow-x-auto border-t border-line bg-white px-4 py-2">
      <span className="shrink-0 text-[13px] text-mut">ခုနက ရပြီ</span>
      {lines.map((l) => (
        <span key={l.id} className="flex shrink-0 items-center gap-1.5 rounded border border-line py-0.5 pr-1 pl-2.5">
          <span className="text-[14px] font-semibold">
            {l.name} ×{l.qty}
          </span>
          {l.status === "ready" ? (
            <button
              onClick={() => act({ type: "unready", lineId: l.id })}
              className="flex items-center gap-1 rounded-sm bg-canvas px-2 text-[13px] font-semibold text-mut"
            >
              <Icon name="undo" size={14} />
              မရသေး
            </button>
          ) : (
            <Icon name="checks" size={15} className="mr-1 text-mut" />
          )}
        </span>
      ))}
    </div>
  );
}

function SoldOut({ station, onClose }: { station: "food" | "drink"; onClose: () => void }) {
  const { data } = useLive<Menu>("/api/view?v=menu");
  const items = data?.items.filter((i) => i.station === station) ?? [];
  const chip = (out: boolean) =>
    `flex h-12 items-center gap-1.5 rounded border px-3 font-semibold whitespace-nowrap ${out ? "border-ink bg-ink text-white" : "border-line2 bg-white"}`;
  return (
    <Sheet title="ကုန်သွားတဲ့ အမယ်" onClose={onClose} width={820}>
      <p className="mb-3 text-mut">နှိပ်ထားတာ စားပွဲထိုးတွေ မှာလို့ မရဘူး။ တစ်မျိုးတည်း ကုန်ရင် ဘေးက အမျိုးအစားကို နှိပ်။ ပြန်ရလာရင် ပြန်နှိပ်ပါ</p>
      <div className="divide-y divide-line">
        {items.map((i) => (
          <div key={i.id} className="flex flex-wrap items-center gap-2 py-2">
            <button onClick={() => act({ type: "soldOut", itemId: i.id, soldOut: !i.soldOut })} className={`${chip(i.soldOut)} min-w-44 text-lg`}>
              {i.soldOut && <Icon name="ban" size={18} />}
              <span className={i.soldOut ? "line-through" : ""}>{i.name}</span>
            </button>
            {!i.soldOut &&
              i.groups.flatMap((g) =>
                g.options.map((o) => (
                  <button key={o.id} onClick={() => act({ type: "optionSoldOut", optionId: o.id, soldOut: !o.soldOut })} className={chip(o.soldOut)}>
                    {o.soldOut && <Icon name="ban" size={16} />}
                    <span className={o.soldOut ? "line-through" : ""}>{o.name}</span>
                  </button>
                )),
              )}
          </div>
        ))}
      </div>
    </Sheet>
  );
}
