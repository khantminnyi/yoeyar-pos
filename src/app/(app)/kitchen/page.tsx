"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { useMe } from "@/components/me";
import { Offline } from "@/components/offline";
import { LogoutButton } from "@/components/ready-column";
import { useFeedback } from "@/components/toast";
import { chime, useSoundOn } from "@/lib/chime";
import { act, ActError, useLive } from "@/lib/live";
import { useAwake } from "./awake";
import { useCalm } from "./calm";
import { CancelRow } from "./cancel-row";
import { NowProvider } from "./now";
import { PileCard, usePiles } from "./piles";
import { Recent } from "./recent";
import type { Line } from "@/lib/views";
import type { Kitchen, Mark, Where } from "./shared";
import { SoldOut } from "./sold-out";
import { SoundBar } from "./sound-bar";
import { Ticket } from "./ticket";

// a tap this soon after the list changed probably meant what was there a moment ago
const SETTLE_MS = 300;
// nothing touched while new orders wait: remind every so often
const NUDGE_MS = 45_000;

export default function KitchenPage() {
  return (
    <Suspense>
      <NowProvider>
        <Stations />
      </NowProvider>
    </Suspense>
  );
}

type Taken = { base: number; n: number; busy: number };

const lineIds = (k: Kitchen) => new Set(k.tickets.flatMap((t) => t.lines.map((l) => l.id)));

// the owner flips between counters. a fresh screen each time, or the other counter's orders ring as new
function Stations() {
  const me = useMe();
  const q = useSearchParams();
  const station = me.role === "food" || me.role === "drink" ? me.role : q.get("s") === "drink" ? "drink" : "food";
  return <KitchenScreen key={station} station={station} />;
}

function KitchenScreen({ station }: { station: "food" | "drink" }) {
  const me = useMe();
  const counterLogin = me.role === "food" || me.role === "drink";
  const canAct = counterLogin || me.role === "owner";
  const viewUrl = `/api/view?v=kitchen&station=${station}`;
  const { data: live, online } = useLive<Kitchen>(viewUrl);
  const touchedAt = useRef(0);
  const data = useCalm(live, touchedAt);
  // any first tap turns the sound on, and the bar leaving shoves the whole list up. that has to wait its turn as well
  const soundOn = useCalm(useSoundOn(), touchedAt);
  const { toast } = useFeedback();
  const [soldOutOpen, setSoldOutOpen] = useState(false);
  // a phone has no room for both lists, so there it's one at a time
  const [side, setSide] = useState<"piles" | "tickets">("tickets");

  // lines tapped as ready. they stay ticked until the server's fresh list drops them,
  // otherwise a slow refresh makes them blink back for a moment
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  // single portions tapped off a line: how many there were at the first tap and how many went since.
  // the server takes them off one by one, until it catches up the screen shows what's left
  const [taken, setTaken] = useState<Map<string, Taken>>(new Map());
  // lines the cook put back themselves, so they don't count as new orders
  const [putBack, setPutBack] = useState<Set<string>>(new Set());
  const [known, setKnown] = useState<{ lines: Set<string>; cancels: Set<number> } | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [cue, setCue] = useState({ n: 0, kind: "new" as "new" | "alert" });
  const [shift, setShift] = useState(0);
  const [lastData, setLastData] = useState(data);
  if (data !== lastData) {
    setLastData(data);
    if (data) {
      const lines = lineIds(data);
      const cancels = new Set(data.cancels.map((c) => c.id));
      if ([...ticked].some((id) => !lines.has(id))) setTicked(new Set([...ticked].filter((id) => lines.has(id))));
      const qty = new Map(data.tickets.flatMap((t) => t.lines.map((l) => [l.id, l.qty] as const)));
      const settled = [...taken].filter(([id, e]) => !qty.has(id) || (!e.busy && qty.get(id)! <= e.base - e.n));
      if (settled.length) setTaken((cur) => new Map([...cur].filter(([id]) => !settled.some(([s]) => s === id))));
      if (known) {
        const added = [...lines].filter((id) => !known.lines.has(id) && !putBack.has(id));
        const removed = [...known.lines].filter((id) => !lines.has(id));
        const newCancel = [...cancels].some((c) => !known.cancels.has(c));
        if (newCancel) setCue({ n: cue.n + 1, kind: "alert" });
        else if (added.length) setCue({ n: cue.n + 1, kind: "new" });
        if (added.length) setFresh(new Set([...fresh, ...added]));
        // the cancel box sits on top and pushes everything down too
        if (added.length || removed.length || newCancel || cancels.size !== known.cancels.size) setShift(shift + 1);
      }
      if (putBack.size) setPutBack(new Set());
      setKnown({ lines, cancels });
    }
  }

  const dataRef = useRef(data);
  const tickedRef = useRef(ticked);
  const takenRef = useRef(taken);
  const sending = useRef(new Set<string>());
  // taps on one line go to the server in order, two at once would both see the same three left
  const inflight = useRef(new Map<string, Promise<unknown>>());
  const shiftedAt = useRef(0);
  const waitingSince = useRef(0);
  const nudgedAt = useRef(0);
  // mark() and the nudge timer don't get remade on every new ticket, they read the latest from these refs.
  // no deps on purpose so it runs after every render, react won't allow writing refs during render
  useEffect(() => {
    dataRef.current = data;
    tickedRef.current = ticked;
    takenRef.current = taken;
  });
  useEffect(() => {
    shiftedAt.current = Date.now();
  }, [shift, soundOn]);

  useEffect(() => {
    if (!cue.n) return;
    chime(cue.kind);
    if (cue.kind === "new") waitingSince.current = Date.now();
  }, [cue]);

  useEffect(() => {
    if (!fresh.size) return;
    const t = setTimeout(() => setFresh(new Set()), 5000);
    return () => clearTimeout(t);
  }, [fresh]);

  // new orders nobody has touched the screen for: repeat the soft chime until someone does
  useEffect(() => {
    if (!canAct) return;
    const t = setInterval(() => {
      const now = Date.now();
      const since = Math.max(waitingSince.current, touchedAt.current, nudgedAt.current);
      if (!waitingSince.current || now - since < NUDGE_MS || !dataRef.current?.tickets.length) return;
      nudgedAt.current = now;
      chime("nudge");
    }, 5000);
    return () => clearInterval(t);
  }, [canAct]);

  // a cancel nobody answered keeps nagging, the waiter is standing there waiting
  const asking = (data?.cancels.length ?? 0) > 0;
  useEffect(() => {
    if (!asking || !canAct) return;
    const t = setInterval(() => chime("alert"), 30_000);
    return () => clearInterval(t);
  }, [asking, canAct]);

  useAwake();

  // the other counter may have already put it back, that is as good as done
  const stillWaiting = useCallback(
    async (ids: string[]) => {
      try {
        const res = await fetch(viewUrl, { cache: "no-store", signal: AbortSignal.timeout(7000) });
        const waiting = lineIds((await res.json()) as Kitchen);
        return ids.filter((id) => waiting.has(id));
      } catch {
        return [];
      }
    },
    [viewUrl],
  );

  const undo = useCallback(
    async (ids: string[]) => {
      setPutBack((cur) => new Set([...cur, ...ids]));
      const res = await Promise.allSettled(ids.map((id) => act<{ lineId: string }>({ type: "unready", lineId: id })));
      // a single portion went back onto the line it came from, which has one more to make again
      const merged = res.flatMap((r, i) => (r.status === "fulfilled" && r.value.lineId !== ids[i] ? [r.value.lineId] : []));
      if (merged.length)
        setTaken((cur) => {
          const next = new Map(cur);
          for (const id of merged) {
            const e = next.get(id);
            if (e) next.set(id, { ...e, n: Math.max(0, e.n - 1) });
          }
          return next;
        });
      setTicked((cur) => new Set([...cur].filter((id) => !ids.includes(id))));
      const refused = ids.filter((_, i) => {
        const r = res[i];
        return r.status === "rejected" && r.reason instanceof ActError && r.reason.code === "bad_state";
      });
      const failed = ids.filter((_, i) => res[i].status === "rejected");
      if (failed.length) setPutBack((cur) => new Set([...cur].filter((id) => !failed.includes(id))));
      const lost = res.filter((r) => r.status === "rejected").length - refused.length;
      const back = refused.length ? await stillWaiting(refused) : [];
      const carried = refused.length - back.length;
      const ok = ids.length - lost - carried;
      if (lost) toast("မသွားဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" });
      else if (carried && ok) toast(`${ok} ခု စာရင်းထဲ ပြန်ထည့်ပြီးပြီ။ ${carried} ခုက စားပွဲကို ပေးပြီးသွားပြီ`, { kind: "alert" });
      else if (carried) toast("ပြင်လို့ မရတော့ဘူး။ စားပွဲကို ပေးပြီးသွားပြီ", { kind: "alert" });
      else toast("စာရင်းထဲ ပြန်ထည့်ပြီးပြီ", { kind: "info", icon: "undo", sound: null });
    },
    [toast, stillWaiting],
  );

  const takeOne = useCallback(
    (l: Line & Where, text: string) => {
      const e = takenRef.current.get(l.id);
      const left = e ? Math.min(l.qty, e.base - e.n) : l.qty;
      if (left <= 0 || tickedRef.current.has(l.id)) return;
      const change = (fn: (cur: Taken) => Taken | null) => {
        const cur = takenRef.current.get(l.id);
        if (!cur) return;
        const next = new Map(takenRef.current);
        const out = fn(cur);
        if (out) next.set(l.id, out);
        else next.delete(l.id);
        setTaken((takenRef.current = next));
      };
      setTaken((takenRef.current = new Map(takenRef.current).set(l.id, { base: e?.base ?? l.qty, n: (e?.n ?? 0) + 1, busy: (e?.busy ?? 0) + 1 })));
      const back = () => change((cur) => ({ ...cur, n: Math.max(0, cur.n - 1) }));
      const run = (inflight.current.get(l.id) ?? Promise.resolve())
        .then(() => act<{ done: string[] }>({ type: "ready", lineId: l.id }))
        .then(
          (r) => {
            // if the list already dropped it, ticking it now would hide it when someone puts it back
            const still = dataRef.current?.tickets.some((t) => t.lines.some((x) => x.id === l.id));
            if (r.done[0] === l.id && still) setTicked((cur) => new Set([...cur, l.id]));
            toast(text, { tag: "ready", icon: "cloche", action: { label: "မရသေး", run: () => undo(r.done) } });
          },
          (err) => {
            back();
            if (err instanceof ActError && err.code === "bad_state") toast("တခြားသူ နှိပ်ပြီးသားပါ", { kind: "info", sound: null });
            else toast(err instanceof ActError && err.code === "not_allowed" ? "ဒီကနေ နှိပ်လို့ မရဘူး" : "မသွားဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" });
          },
        )
        .finally(() => {
          if (inflight.current.get(l.id) === run) inflight.current.delete(l.id);
          // the fresh list may have come before this answer did, then nothing else would tidy up
          const now = dataRef.current?.tickets.flatMap((t) => t.lines).find((x) => x.id === l.id);
          change((cur) => (cur.busy <= 1 && (!now || now.qty <= cur.base - cur.n) ? null : { ...cur, busy: cur.busy - 1 }));
        });
      inflight.current.set(l.id, run);
    },
    [toast, undo],
  );

  const mark = useCallback<Mark>(
    async (lines, text, one) => {
      if (!canAct || Date.now() - shiftedAt.current < SETTLE_MS) return;
      if (one) return takeOne(lines[0], text);
      const ids = lines.map((l) => l.id).filter((id) => !tickedRef.current.has(id) && !sending.current.has(id));
      if (!ids.length) return;
      ids.forEach((id) => sending.current.add(id));
      setTicked((cur) => new Set([...cur, ...ids]));
      try {
        // single taps still on their way go first, or they'd find the line already done
        await Promise.all(ids.map((id) => inflight.current.get(id)));
        const r = await act<{ done: string[] }>({ type: "readyMany", lineIds: ids });
        // the other counter got there first. nothing went wrong, so no alarm
        if (r.done.length === 0) toast("တခြားသူ နှိပ်ပြီးသားပါ", { kind: "info", sound: null });
        else toast(text, { tag: "ready", icon: "cloche", action: { label: "မရသေး", run: () => undo(r.done) } });
      } catch (e) {
        setTicked((cur) => new Set([...cur].filter((id) => !ids.includes(id))));
        toast(e instanceof ActError && e.code === "not_allowed" ? "ဒီကနေ နှိပ်လို့ မရဘူး" : "မသွားဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" });
      } finally {
        ids.forEach((id) => sending.current.delete(id));
      }
    },
    [canAct, toast, undo, takeOne],
  );

  const tickets = data?.tickets ?? [];
  const piles = usePiles(tickets);
  const pilesTitle = station === "food" ? "လုပ်ရမယ့် စာရင်း" : "ဖျော်ရမယ့် စာရင်း";
  const left = (l: Line) => {
    if (ticked.has(l.id)) return 0;
    const e = taken.get(l.id);
    return e ? Math.max(0, Math.min(l.qty, e.base - e.n)) : l.qty;
  };
  const waiting = tickets.reduce((s, t) => s + t.lines.reduce((x, l) => x + left(l), 0), 0);
  const head = "flex min-h-12 shrink-0 items-center gap-1.5 rounded border border-line2 bg-white px-3.5 font-semibold whitespace-nowrap";
  const tickedIn = (lines: Line[]) =>
    lines
      .filter((l) => ticked.has(l.id) || taken.has(l.id))
      .map((l) => `${l.id}=${left(l)}`)
      .join(",");
  const isFresh = (lines: { id: string }[]) => lines.some((l) => fresh.has(l.id));

  return (
    <main
      className="flex h-full flex-col"
      onPointerDown={() => {
        touchedAt.current = Date.now();
        waitingSince.current = 0;
      }}
    >
      <Offline online={online} />
      {canAct && !soundOn && <SoundBar />}
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-white px-4 py-2">
        {!counterLogin && (
          <Link href="/tables" className={`${head} pl-2`}>
            <Icon name="back" size={22} />
            ပြန်
          </Link>
        )}
        <h1 className="text-2xl leading-[1.8] font-bold whitespace-nowrap">{station === "food" ? "မီးဖိုချောင်" : "လက်ဖက်ရည် ကောင်တာ"}</h1>
        <span className="num flex min-h-9 items-center rounded bg-wait-light px-3 font-bold whitespace-nowrap text-wait">
          <Icon name="pot" size={18} className="mr-1.5" />
          {waiting} ခု ကျန်သေး
        </span>
        {!canAct && <span className="rounded bg-canvas px-2.5 py-0.5 font-semibold whitespace-nowrap text-mut">ကြည့်ရုံပဲ</span>}
        <div className="flex-1" />
        {!counterLogin && (
          <div className="flex overflow-hidden rounded border border-line2">
            {(["food", "drink"] as const).map((s) => (
              <Link
                key={s}
                href={`/kitchen?s=${s}`}
                className={`flex min-h-12 items-center px-3.5 font-semibold whitespace-nowrap ${station === s ? "bg-ink text-white" : "bg-white"}`}
              >
                {s === "food" ? "မီးဖိုချောင်" : "လက်ဖက်ရည် ကောင်တာ"}
              </Link>
            ))}
          </div>
        )}
        {canAct && (
          <button onClick={() => setSoldOutOpen(true)} className={head}>
            <Icon name="ban" size={20} />
            ကုန်တာ၊ ကြာတာ
            {data && data.soldOut.length > 0 && <span className="num rounded bg-ink px-2 text-white">{data.soldOut.length}</span>}
            {data && data.slow > 0 && (
              <span className="flex items-center gap-1 rounded border border-ink px-1.5">
                <Icon name="clock" size={15} />
                <span className="num">{data.slow}</span>
              </span>
            )}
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
        <div className={`max-h-[40%] space-y-2 overflow-y-auto border-b px-4 py-2.5 ${data.cancels.some((c) => !c.to) ? "border-cancel/30 bg-cancel-light" : "border-line bg-white"}`}>
          {data.cancels.map((c) => (
            <CancelRow key={c.id} c={c} canAct={canAct} />
          ))}
        </div>
      )}

      {data && tickets.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-mut">
          <Icon name="checkCircle" size={56} className="text-faint" />
          <p className="text-xl">လုပ်စရာ အော်ဒါ မရှိဘူး</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 border-b border-line bg-white px-3 py-2 sm:hidden">
            {(["tickets", "piles"] as const).map((k) => (
              <button
                key={k}
                onClick={() => setSide(k)}
                className={`flex min-h-12 items-center justify-center gap-1.5 rounded border px-2 font-semibold whitespace-nowrap ${
                  side === k ? "border-ink bg-ink text-white" : "border-line2 bg-white"
                }`}
              >
                <Icon name={k === "piles" ? "layers" : "list"} size={18} />
                {k === "piles" ? pilesTitle : "စားပွဲအလိုက်"}
              </button>
            ))}
          </div>
          <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-1 sm:grid-rows-[minmax(0,2fr)_minmax(0,3fr)] lg:grid-cols-[minmax(320px,36vw)_minmax(0,1fr)] lg:grid-rows-1">
            <section className={`${side === "piles" ? "flex" : "hidden"} min-h-0 flex-col border-line bg-white sm:flex sm:border-b lg:border-r lg:border-b-0`}>
              <h2 className="hidden items-center gap-2 px-4 pt-3 pb-1 font-bold text-mut sm:flex">
                <Icon name="layers" size={18} />
                {pilesTitle}
              </h2>
              <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-1 items-start gap-2.5 overflow-y-auto px-3 pt-2 pb-3 sm:grid-cols-2 sm:pt-1 lg:grid-cols-1">
                {piles.map((p) => (
                  <PileCard key={p.key} p={p} tickedKey={tickedIn(p.parts)} fresh={isFresh(p.parts)} canAct={canAct} mark={mark} />
                ))}
              </div>
            </section>
            <section className={`${side === "tickets" ? "flex" : "hidden"} min-h-0 min-w-0 flex-col sm:flex`}>
              <h2 className="hidden items-center gap-2 px-4 pt-3 pb-1 font-bold text-mut sm:flex">
                <Icon name="list" size={18} />
                စားပွဲအလိုက်
              </h2>
              <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(min(270px,100%),1fr))] items-start gap-3 overflow-y-auto px-3 pt-2 pb-3 sm:pt-1">
                {tickets.map((t) => (
                  <Ticket key={`${t.tabId}:${t.round}`} t={t} tickedKey={tickedIn(t.lines)} fresh={isFresh(t.lines)} canAct={canAct} mark={mark} />
                ))}
              </div>
            </section>
          </div>
        </>
      )}

      {data && data.recent.length > 0 && <Recent lines={data.recent} canAct={canAct} undo={undo} />}
      {soldOutOpen && <SoldOut station={station} onClose={() => setSoldOutOpen(false)} />}
    </main>
  );
}
