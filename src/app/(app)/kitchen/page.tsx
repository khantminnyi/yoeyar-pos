"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { Chips } from "@/components/chips";
import { Icon } from "@/components/icons";
import { useMe } from "@/components/me";
import { Offline } from "@/components/offline";
import { LogoutButton, TableBadge } from "@/components/ready-column";
import { Sheet } from "@/components/sheet";
import { useFeedback } from "@/components/toast";
import { chime } from "@/lib/chime";
import { act, ActError, useLive, useNow } from "@/lib/live";
import { clock, LATE, minutes } from "@/lib/my";
import type { CancelAsk, KitchenTicket, Line, Menu, RecentLine } from "@/lib/views";

type Kitchen = { tickets: KitchenTicket[]; recent: RecentLine[]; cancels: CancelAsk[]; soldOut: { id: number; name: string }[] };
type Where = { tableLabel: string; tableKind: "table" | "takeaway" };
type Mark = (lines: (Line & Where)[], text: string) => void;

const where = (w: Where) => (w.tableKind === "takeaway" ? `ပါဆယ် ${w.tableLabel}` : w.tableLabel);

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
  const counterLogin = me.role === "food" || me.role === "drink";
  const canAct = counterLogin || me.role === "owner";
  const { data, online } = useLive<Kitchen>(`/api/view?v=kitchen&station=${station}`);
  const now = useNow();
  const { toast } = useFeedback();
  const [soldOutOpen, setSoldOutOpen] = useState(false);
  const [sound, setSound] = useState(false);

  // lines tapped as ready. they stay ticked until the server's fresh list drops them,
  // otherwise a slow refresh makes them blink back for a moment
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [lastData, setLastData] = useState(data);
  if (data !== lastData) {
    setLastData(data);
    const ids = new Set(data?.tickets.flatMap((t) => t.lines.map((l) => l.id)));
    if ([...ticked].some((id) => !ids.has(id))) setTicked(new Set([...ticked].filter((id) => ids.has(id))));
  }

  // chime when new lines or cancel requests turn up
  const putBack = useRef(new Set<string>());
  const sending = useRef(new Set<string>());
  const seen = useRef<{ lines: Set<string>; cancels: Set<number> } | null>(null);
  useEffect(() => {
    if (!data) return;
    const lines = new Set(data.tickets.flatMap((t) => t.lines.map((l) => l.id)));
    const cancels = new Set(data.cancels.map((c) => c.id));
    if (seen.current) {
      if ([...cancels].some((c) => !seen.current!.cancels.has(c))) chime("alert");
      else if ([...lines].some((l) => !seen.current!.lines.has(l) && !putBack.current.has(l))) chime("new");
    }
    seen.current = { lines, cancels };
    putBack.current.clear();
  }, [data]);

  // a cancel nobody answered keeps nagging, the waiter is standing there waiting
  const asking = (data?.cancels.length ?? 0) > 0;
  useEffect(() => {
    if (!asking || !canAct) return;
    const t = setInterval(() => chime("alert"), 30_000);
    return () => clearInterval(t);
  }, [asking, canAct]);

  async function undo(ids: string[]) {
    ids.forEach((id) => putBack.current.add(id));
    const res = await Promise.allSettled(ids.map((id) => act({ type: "unready", lineId: id })));
    setTicked((cur) => new Set([...cur].filter((id) => !ids.includes(id))));
    const failed = res.filter((r) => r.status === "rejected").length;
    if (failed && failed < ids.length) toast(`${ids.length - failed} ခု ပြန်ထည့်ပြီး၊ ${failed} ခုက စားပွဲကို ပေးပြီးသွားပြီ`, { kind: "alert" });
    else if (failed) toast("ပြင်လို့ မရတော့ဘူး။ စားပွဲကို ပေးပြီးသွားပြီ", { kind: "alert" });
    else toast("ပြန်ထည့်ပြီးပြီ", { kind: "info", icon: "undo", sound: null });
  }

  const mark: Mark = async (lines, text) => {
    if (!canAct) return;
    const ids = lines.map((l) => l.id).filter((id) => !ticked.has(id) && !sending.current.has(id));
    if (!ids.length) return;
    ids.forEach((id) => sending.current.add(id));
    setTicked((cur) => new Set([...cur, ...ids]));
    try {
      const r = await act<{ done: string[] }>({ type: "readyMany", lineIds: ids });
      if (r.done.length === 0) toast("ဒါ ရပြီးသွားပြီ ဒါမှမဟုတ် ဖျက်ပြီးသွားပြီ", { kind: "info" });
      else toast(text, { icon: "cloche", action: { label: "မရသေး", run: () => undo(r.done) } });
    } catch (e) {
      setTicked((cur) => new Set([...cur].filter((id) => !ids.includes(id))));
      toast(e instanceof ActError && e.code === "not_allowed" ? "ဒီကောင်တာက နှိပ်လို့မရဘူး" : "မသွားဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" });
    } finally {
      ids.forEach((id) => sending.current.delete(id));
    }
  };

  const tickets = data?.tickets ?? [];
  const waiting = tickets.reduce((s, t) => s + t.lines.filter((l) => !ticked.has(l.id)).reduce((x, l) => x + l.qty, 0), 0);
  const head = "flex min-h-12 shrink-0 items-center gap-1.5 rounded border border-line2 bg-white px-3.5 font-semibold whitespace-nowrap";

  return (
    <main className="flex h-full flex-col" onPointerDown={() => setSound(true)}>
      <Offline online={online} />
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-white px-4 py-2">
        {!counterLogin && (
          <Link href="/tables" className={`${head} pl-2`}>
            <Icon name="back" size={22} />
            ပြန်
          </Link>
        )}
        <h1 className="text-2xl leading-[1.7] font-bold whitespace-nowrap">{station === "food" ? "မီးဖိုချောင်" : "လက်ဖက်ရည် ကောင်တာ"}</h1>
        <span className="num flex min-h-9 items-center rounded bg-wait-light px-3 font-bold whitespace-nowrap text-wait">
          <Icon name="pot" size={18} className="mr-1.5" />
          {waiting} ခု စောင့်နေ
        </span>
        {!canAct && <span className="rounded bg-canvas px-2.5 py-0.5 font-semibold whitespace-nowrap text-mut">ကြည့်ရုံပဲ</span>}
        <div className="flex-1" />
        {!sound && canAct && (
          <span className="hidden items-center gap-1.5 whitespace-nowrap text-mut md:flex">
            <Icon name="bell" size={18} />
            အသံဖွင့်ဖို့ တစ်ချက်နှိပ်ပါ
          </span>
        )}
        {!counterLogin && (
          <div className="flex overflow-hidden rounded border border-line2">
            {(["food", "drink"] as const).map((s) => (
              <Link
                key={s}
                href={`/kitchen?s=${s}`}
                className={`flex min-h-12 items-center px-3.5 font-semibold whitespace-nowrap ${station === s ? "bg-ink text-white" : "bg-white"}`}
              >
                {s === "food" ? "မီးဖိုချောင်" : "လက်ဖက်ရည်"}
              </Link>
            ))}
          </div>
        )}
        {canAct && (
          <button onClick={() => setSoldOutOpen(true)} className={head}>
            <Icon name="ban" size={20} />
            ကုန်ပြီ
            {data && data.soldOut.length > 0 && <span className="num rounded bg-ink px-2 text-white">{data.soldOut.length}</span>}
          </button>
        )}
        {counterLogin && (
          <>
            <span className="hidden items-center gap-1.5 font-semibold whitespace-nowrap text-mut md:flex">
              <Icon name="user" size={18} />
              {me.name}
            </span>
            <LogoutButton className={head} />
          </>
        )}
      </header>

      {data && data.cancels.length > 0 && (
        <div className="space-y-2 border-b border-cancel/30 bg-cancel-light px-4 py-2.5">
          {data.cancels.map((c) => (
            <CancelRow key={c.id} c={c} canAct={canAct} />
          ))}
        </div>
      )}

      {data && tickets.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-mut">
          <Icon name="checkCircle" size={56} className="text-faint" />
          <p className="text-xl">စောင့်နေတဲ့ အော်ဒါ မရှိဘူး</p>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,2fr)_minmax(0,3fr)] lg:grid-cols-[minmax(320px,36vw)_minmax(0,1fr)] lg:grid-rows-1">
          <section className="flex min-h-0 flex-col border-b border-line bg-white lg:border-r lg:border-b-0">
            <h2 className="flex items-center gap-2 px-4 pt-3 pb-2 font-bold text-mut">
              <Icon name="layers" size={18} />
              {station === "food" ? "ချက်ရမယ့် စာရင်း" : "ဖျော်ရမယ့် စာရင်း"}
            </h2>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
              <Piles tickets={tickets} ticked={ticked} now={now} canAct={canAct} mark={mark} />
            </div>
          </section>
          <section className="flex min-h-0 min-w-0 flex-col">
            <h2 className="flex items-center gap-2 px-4 pt-3 pb-2 font-bold text-mut">
              <Icon name="list" size={18} />
              စားပွဲအလိုက်
            </h2>
            <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(270px,1fr))] items-start gap-3 overflow-y-auto px-3 pb-3">
              {tickets.map((t) => (
                <Ticket key={`${t.tabId}:${t.round}`} t={t} ticked={ticked} now={now} canAct={canAct} mark={mark} />
              ))}
            </div>
          </section>
        </div>
      )}

      {data && data.recent.length > 0 && <Recent lines={data.recent} canAct={canAct} undo={undo} />}
      {soldOutOpen && <SoldOut station={station} onClose={() => setSoldOutOpen(false)} />}
    </main>
  );
}

function Tick({ on, size = 48 }: { on: boolean; size?: number }) {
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

function Ticket({ t, ticked, now, canAct, mark }: { t: KitchenTicket; ticked: Set<string>; now: number; canAct: boolean; mark: Mark }) {
  const mins = minutes(t.sentAt, now);
  const late = mins >= LATE.kitchen;
  const left = t.lines.filter((l) => !ticked.has(l.id));
  const withWhere = (l: Line) => ({ ...l, tableLabel: t.tableLabel, tableKind: t.tableKind });
  return (
    <div className={`anim-in overflow-hidden rounded bg-white shadow-[var(--shadow-card)] ${late ? "ring-2 ring-late" : ""}`}>
      <div className={`flex items-center gap-3 px-3 py-2 ${late ? "bg-late-light" : ""}`}>
        <TableBadge label={t.tableLabel} kind={t.tableKind} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{t.waiterName}</p>
          {t.round > 1 && <p className="text-[15px] text-mut">ထပ်မှာတာ</p>}
        </div>
        <span className={`num flex items-center gap-1 font-bold whitespace-nowrap ${late ? "text-late" : "text-mut"}`}>
          <Icon name="clock" size={17} />
          {clock(t.sentAt, now)}
        </span>
      </div>
      {t.tabNote && (
        <p className="mx-3 mb-1.5 flex items-center gap-1.5 rounded bg-note-light px-2.5 py-0.5 font-semibold text-note">
          <Icon name="note" size={17} />
          {t.tabNote}
        </p>
      )}
      {t.lines.map((l) => {
        const on = ticked.has(l.id);
        return (
          <button
            key={l.id}
            disabled={!canAct || on}
            onClick={() => mark([withWhere(l)], `${where(t)} · ${l.name} ရပြီ`)}
            className={`flex w-full items-center gap-3 border-t border-line px-3 py-2.5 text-left transition-colors ${on ? "bg-ready-light" : ""}`}
          >
            <span className={`num w-9 shrink-0 text-center text-2xl font-bold ${on ? "text-ready" : ""}`}>{l.qty}</span>
            <span className="min-w-0 flex-1">
              <span className={`block text-lg leading-[1.7] font-semibold ${on ? "text-ready line-through" : ""}`}>{l.name}</span>
              <Chips options={l.options} note={l.note} parcel={l.parcel} big />
              {l.pendingCancel > 0 && (
                <span className="mt-1 flex items-center gap-1 font-semibold text-cancel">
                  <Icon name="bell" size={16} />
                  {l.pendingCancel} ခု ဖျက်ချင်တယ်တဲ့
                </span>
              )}
            </span>
            {canAct && <Tick on={on} />}
          </button>
        );
      })}
      {canAct && left.length > 1 && (
        <button
          onClick={() => mark(left.map(withWhere), `${where(t)} · အကုန်ရပြီ`)}
          className="flex min-h-14 w-full items-center justify-center gap-2 border-t border-line bg-ready text-lg font-bold whitespace-nowrap text-white"
        >
          <Icon name="checks" size={22} />
          အကုန်ရပြီ
        </button>
      )}
    </div>
  );
}

// same item, same choices, same remark, same parcel-or-not: cook them together
function Piles({ tickets, ticked, now, canAct, mark }: { tickets: KitchenTicket[]; ticked: Set<string>; now: number; canAct: boolean; mark: Mark }) {
  const piles = new Map<string, { key: string; sample: Line; parts: (Line & Where)[] }>();
  for (const t of tickets) {
    for (const l of t.lines) {
      const key = `${l.itemId ?? l.name}|${l.options.map((o) => `${o.group}:${o.name}`).sort().join(",")}|${l.note ?? ""}|${l.parcel ? "p" : ""}`;
      const p = piles.get(key) ?? { key, sample: l, parts: [] };
      p.parts.push({ ...l, tableLabel: t.tableLabel, tableKind: t.tableKind });
      piles.set(key, p);
    }
  }
  const list = [...piles.values()].sort(
    (a, b) => Math.min(...a.parts.map((x) => x.createdAt)) - Math.min(...b.parts.map((x) => x.createdAt)),
  );

  return (
    <div className="space-y-2.5">
      {list.map((p) => {
        const left = p.parts.filter((x) => !ticked.has(x.id));
        const total = left.reduce((s, x) => s + x.qty, 0);
        const oldest = Math.min(...p.parts.map((x) => x.createdAt));
        const late = minutes(oldest, now) >= LATE.kitchen;
        const done = left.length === 0;
        return (
          <div
            key={p.key}
            className={`anim-in rounded border-2 p-3 transition-colors ${done ? "border-ready/40 bg-ready-light" : late ? "border-late bg-white" : "border-line bg-white"}`}
          >
            <div className="flex items-start gap-3">
              <span className={`num flex min-h-14 min-w-14 items-center justify-center rounded px-2 text-3xl font-bold text-white ${done ? "bg-ready" : "bg-ink"}`}>
                {done ? <Icon name="check" size={28} /> : total}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xl leading-[1.7] font-bold">{p.sample.name}</p>
                <Chips options={p.sample.options} note={p.sample.note} parcel={p.sample.parcel} big />
              </div>
              <span className={`num flex items-center gap-1 pt-1 font-semibold whitespace-nowrap ${late ? "text-late" : "text-mut"}`}>
                <Icon name="clock" size={16} />
                {clock(oldest, now)}
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {p.parts.map((x) => {
                const on = ticked.has(x.id);
                return (
                  <button
                    key={x.id}
                    disabled={!canAct || on}
                    onClick={() => mark([x], `${where(x)} · ${x.name} ရပြီ`)}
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
                    <span className="num">×{x.qty}</span>
                    {x.pendingCancel > 0 && !on && <Icon name="bell" size={18} className="animate-pulse text-cancel" />}
                    {on && <Icon name="check" size={18} />}
                  </button>
                );
              })}
              {canAct && left.length > 1 && (
                <button
                  onClick={() => mark(left, `${p.sample.name} ${total} ခု ရပြီ`)}
                  className="ml-auto flex min-h-12 items-center gap-2 rounded bg-ready px-4 font-bold whitespace-nowrap text-white"
                >
                  <Icon name="checks" size={20} />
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

function CancelRow({ c, canAct }: { c: CancelAsk; canAct: boolean }) {
  const [busy, setBusy] = useState(false);
  const { toast } = useFeedback();
  async function decide(accept: boolean) {
    setBusy(true);
    try {
      await act({ type: "decideCancel", cancelId: c.id, accept });
      toast(accept ? `${where(c)} · ${c.name} ဖျက်လိုက်ပြီ` : `${where(c)} · ${c.name} လုပ်ပြီးသားလို့ ပြောလိုက်ပြီ`, { icon: accept ? "xCircle" : "checkCircle" });
    } catch {
      toast("မသွားဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" });
      setBusy(false);
    }
  }
  return (
    <div className="anim-in flex flex-wrap items-center gap-3 rounded bg-white px-3 py-2 shadow-[var(--shadow-card)]">
      <Icon name="bell" size={26} className="shrink-0 animate-pulse text-cancel" />
      <TableBadge label={c.tableLabel} kind={c.tableKind} />
      <span className="min-w-0 flex-1">
        <span className="block text-lg leading-[1.7] font-bold text-cancel">
          {c.name} <span className="num">×{c.qty}</span> ဖျက်ချင်တယ်တဲ့
        </span>
        <Chips options={c.options} note={c.note} parcel={c.parcel} />
        {c.askedBy && <span className="text-mut">{c.askedBy} ပြောတာ</span>}
      </span>
      {canAct && (
        <div className="flex gap-2">
          <button
            disabled={busy}
            onClick={() => decide(false)}
            className="flex min-h-14 items-center gap-2 rounded border-2 border-line2 bg-white px-4 font-semibold whitespace-nowrap disabled:opacity-50"
          >
            <Icon name="pot" size={20} />
            လုပ်ပြီးသား
          </button>
          <button
            disabled={busy}
            onClick={() => decide(true)}
            className="flex min-h-14 items-center gap-2 rounded bg-cancel px-5 text-lg font-bold whitespace-nowrap text-white disabled:opacity-50"
          >
            <Icon name="check" size={22} />
            ဖျက်လိုက်ပြီ
          </button>
        </div>
      )}
    </div>
  );
}

function Recent({ lines, canAct, undo }: { lines: RecentLine[]; canAct: boolean; undo: (ids: string[]) => Promise<void> }) {
  return (
    <div className="flex items-center gap-2 overflow-x-auto border-t border-line bg-white px-4 py-2">
      <span className="shrink-0 font-semibold whitespace-nowrap text-mut">ခုနက ရပြီ</span>
      {lines.map((l) => (
        <span key={l.id} className="flex min-h-12 shrink-0 items-center gap-2 rounded border border-line pr-1 pl-2.5 whitespace-nowrap">
          <span className="font-bold">{where(l)}</span>
          <span>
            {l.name} <span className="num">×{l.qty}</span>
          </span>
          {l.status === "ready" && canAct ? (
            <button onClick={() => undo([l.id])} className="flex min-h-10 items-center gap-1 rounded bg-canvas px-2.5 font-semibold text-mut">
              <Icon name="undo" size={16} />
              မရသေး
            </button>
          ) : l.status === "served" ? (
            <span className="flex items-center gap-1 pr-2 text-[15px] text-mut">
              <Icon name="checkCircle" size={16} />
              ပေးပြီး
            </span>
          ) : (
            <span className="pr-1" />
          )}
        </span>
      ))}
    </div>
  );
}

function SoldOut({ station, onClose }: { station: "food" | "drink"; onClose: () => void }) {
  const { data } = useLive<Menu>("/api/view?v=menu");
  const { toast } = useFeedback();
  const items = data?.items.filter((i) => i.station === station) ?? [];
  const flip = (a: Parameters<typeof act>[0], name: string, out: boolean) =>
    act(a).then(
      () => toast(out ? `${name} ကုန်ပြီ` : `${name} ပြန်ရှိပြီ`, { icon: out ? "ban" : "checkCircle" }),
      () => toast("မသွားဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" }),
    );
  const chip = (out: boolean) =>
    `flex min-h-12 items-center gap-1.5 rounded border-2 px-3 font-semibold whitespace-nowrap ${out ? "border-ink bg-ink text-white" : "border-line2 bg-white"}`;
  return (
    <Sheet title="ကုန်သွားတဲ့ အမယ်" onClose={onClose} width={820}>
      <p className="mb-3 text-mut">နှိပ်ထားတာ စားပွဲထိုးတွေ မှာလို့ မရဘူး။ တစ်မျိုးတည်း ကုန်ရင် ဘေးက အမျိုးအစားကို နှိပ်။ ပြန်ရလာရင် ပြန်နှိပ်ပါ</p>
      <div className="divide-y divide-line">
        {items.map((i) => (
          <div key={i.id} className="flex flex-wrap items-center gap-2 py-2">
            <button
              onClick={() => flip({ type: "soldOut", itemId: i.id, soldOut: !i.soldOut }, i.name, !i.soldOut)}
              className={`${chip(i.soldOut)} min-w-44 text-lg`}
            >
              {i.soldOut && <Icon name="ban" size={18} />}
              <span className={i.soldOut ? "line-through" : ""}>{i.name}</span>
            </button>
            {!i.soldOut &&
              i.groups.flatMap((g) =>
                g.options.map((o) => (
                  <button
                    key={o.id}
                    onClick={() => flip({ type: "optionSoldOut", optionId: o.id, soldOut: !o.soldOut }, `${i.name} (${o.name})`, !o.soldOut)}
                    className={chip(o.soldOut)}
                  >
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
