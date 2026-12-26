"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { useMe } from "@/components/me";
import { Offline } from "@/components/offline";
import { ReadyColumn, TableBadge } from "@/components/ready-column";
import { useFeedback } from "@/components/toast";
import { addLine, type Draft, draftOut, itemOut, matchOptions, parseSaved, repeatInto, sameKind, servings, setQty, stringifySaved, sweepDrafts, unitPrice } from "@/lib/draft";
import { act, ActError, newId, useClient, useLive, useNow } from "@/lib/live";
import { kyat, LATE, minutes, sat, tableName } from "@/lib/my";
import type { Decision, Line, Menu, MenuItem, PayMethod, ReadyLine, TabView } from "@/lib/views";
import { DraftRow, HeadBtn, RoundHead, SentLine } from "./lines";
import { CategoryStrip, ItemGrid, POPULAR } from "./menu";
import { PaySheet, usePay } from "./pay";
import { Picker, type Picked } from "./picker";
import { CancelSheet, NoteSheet, QtySheet } from "./sheets";
import { TablePick, type Moved } from "./table-pick";

function writeDraft(key: string, lines: Draft[]) {
  if (lines.length) localStorage.setItem(key, stringifySaved(lines, Date.now()));
  else localStorage.removeItem(key);
}

const noIds: ReadonlySet<string> = new Set();

export default function TabPage() {
  const tabId = Number(useParams<{ id: string }>().id);
  // the draft comes out of localStorage, so only render on the tablet
  if (!useClient()) return null;
  return <Order key={tabId} tabId={tabId} />;
}

function Order({ tabId }: { tabId: number }) {
  const router = useRouter();
  const me = useMe();
  // everything here counts in minutes, no need to redraw the order every second
  const now = useNow(10_000);
  const { toast, confirm } = useFeedback();
  const { data, online, gone } = useLive<{
    tab: TabView;
    ready: ReadyLine[];
    decided: Decision[];
    methods: PayMethod[];
    cashNotes: boolean;
  }>(`/api/view?v=tab&id=${tabId}`);
  const { data: menu } = useLive<Menu>("/api/view?v=menu");

  const [cat, setCat] = useState(POPULAR);
  // per person too, so someone else logging in on this tablet doesn't send what they left
  const key = `draft:${me.id}:${tabId}`;
  const [draft, setDraft] = useState<Draft[]>(() => {
    try {
      return parseSaved(localStorage.getItem(key)).lines;
    } catch (e) {
      console.warn("bad draft thrown away", e);
      return [];
    }
  });
  const [picking, setPicking] = useState<{
    item: MenuItem;
    draftId?: string;
    replace?: Line;
    start?: Partial<Picked>;
    warning?: string;
    hint?: string;
  } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [sheet, setSheet] = useState<null | "move" | "merge" | "note" | { cancel: Line }>(null);
  const [typing, setTyping] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [inflight, setInflight] = useState(noIds);
  const [paying, setPaying] = useState(false);
  const { pay, closing } = usePay(() => router.replace("/tables"));
  const [problem, setProblem] = useState<string | null>(null);
  // narrow screens show the menu or the order, never both
  const [wantOrder, setShowOrder] = useState(false);

  const draftRef = useRef(draft);
  const sendingRef = useRef(false);
  const inflightRef = useRef(noIds);
  const alive = useRef(true);
  const warned = useRef(false);
  const merged = useRef(false);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    try {
      sweepDrafts(localStorage, Date.now());
    } catch (e) {
      console.warn("old drafts not cleaned", e);
    }
  }, []);

  // the draft lives on the tablet until the server takes it, so a reload
  // or a dropped connection never loses what the waiter typed in
  useEffect(() => {
    draftRef.current = draft;
    try {
      writeDraft(key, draft);
    } catch (e) {
      console.warn("draft not saved", e);
      if (!warned.current) {
        warned.current = true;
        toast("ဒီစက်က အော်ဒါ မှတ်မထားနိုင်ဘူး။ ပို့ပြီးမှ ထွက်ပါ", { kind: "alert" });
      }
    }
  }, [draft, key, toast]);

  // someone else closed or merged this table. if nothing is waiting to be sent just leave,
  // otherwise stay so the waiter sees what didn't go out
  const stuck = gone && draft.length > 0;
  // what went wrong is written next to the order, so a phone has to be on that side to see it
  const showOrder = wantOrder || stuck;
  useEffect(() => {
    // after a merge this table is gone too, but moved() is already on its way to the other one
    if (gone && !stuck && !merged.current) router.replace("/tables");
  }, [gone, stuck, router]);

  const tab = data?.tab;

  // a send whose answer got lost on bad wifi may still have gone in. once the table shows
  // those lines, drop them from the draft so an edit can't send them a second time
  const [seen, setSeen] = useState(data);
  if (data !== seen) {
    setSeen(data);
    const inTab = new Set(data?.tab.lines.map((l) => l.id));
    if (draft.some((d) => inTab.has(d.id))) {
      setDraft((cur) => cur.filter((d) => !inTab.has(d.id)));
      setProblem(null);
    }
  }

  const parcelByDefault = tab?.kind === "takeaway";
  const items = new Map(menu?.items.map((i) => [i.id, i]) ?? []);
  const shown = menu?.items.filter((i) => (cat === POPULAR ? i.popular : i.categoryId === cat)) ?? [];
  const notesFor = (item: MenuItem) => menu?.notes.filter((n) => n.station === item.counter).map((n) => n.text) ?? [];
  const draftCount = draft.reduce((s, d) => s + d.qty, 0);

  const perItem = new Map<number, number>();
  const perCat = new Map<number, number>();
  for (const d of draft) {
    perItem.set(d.itemId, (perItem.get(d.itemId) ?? 0) + d.qty);
    const c = items.get(d.itemId)?.categoryId;
    if (c !== undefined) perCat.set(c, (perCat.get(c) ?? 0) + d.qty);
  }

  // sold out since it went into the draft, or the owner took it off the menu
  const outDraft = new Set(
    menu
      ? draft
          .filter((d) => {
            const it = items.get(d.itemId);
            return !it || draftOut(d, it);
          })
          .map((d) => d.id)
      : [],
  );

  function addDraft(itemId: number, p: Picked, replaceId?: string) {
    setProblem(null);
    setDraft((cur) => addLine(cur, { itemId, ...p }, newId, replaceId, inflightRef.current));
  }

  function tapItem(item: MenuItem) {
    if (itemOut(item)) return;
    if (item.groups.length === 0) addDraft(item.id, { optionIds: [], note: "", qty: 1, parcel: !!parcelByDefault });
    else setPicking({ item });
  }

  function removeDraft(d: Draft) {
    setDraft((cur) => cur.filter((x) => x.id !== d.id));
    toast(`${items.get(d.itemId)?.name ?? "တစ်ခု"} ဖယ်ပြီးပြီ`, {
      kind: "info",
      icon: "trash",
      sound: null,
      action: { label: "ပြန်ထည့်", run: () => setDraft((cur) => [...cur, { ...d, id: newId() }]) },
    });
  }

  function dropOut() {
    const out = draft.filter((d) => outDraft.has(d.id));
    setDraft((cur) => cur.filter((d) => !outDraft.has(d.id)));
    toast(`ကုန်တာ ${out.length} ခု ဖယ်ပြီးပြီ`, {
      kind: "info",
      icon: "trash",
      sound: null,
      action: { label: "ပြန်ထည့်", run: () => setDraft((cur) => [...cur, ...out.map((d) => ({ ...d, id: newId() }))]) },
    });
  }

  function repeat(lines: Line[]) {
    setProblem(null);
    const before = draft;
    const r = repeatInto(draft, lines, items, newId, inflightRef.current);
    if (r.added > 0) {
      setDraft(r.draft);
      toast(`ထပ်ထည့်ပြီးပြီ · ${r.added} ခု`, {
        kind: "info",
        icon: "plus",
        action: {
          label: "ပြန်ဖယ်",
          run: () => {
            if (draftRef.current === r.draft) setDraft(before);
            else toast("ပြင်ပြီးသွားပြီ။ တစ်ခုချင်း ဖယ်ပါ", { kind: "info" });
          },
        },
      });
    }
    if (r.skipped.length) toast(`ထည့်လို့ မရဘူး၊ ကုန်သွားလို့ ဒါမှမဟုတ် ပြောင်းသွားလို့: ${r.skipped.join("၊ ")}`, { kind: "alert" });
  }

  async function send() {
    if (sendingRef.current || !draft.length || stuck) return;
    if (outDraft.size > 0) {
      setShowOrder(true);
      toast("ကုန်တာ ပါနေတယ်။ ဖယ်ပြီးမှ ပို့ပါ", { kind: "alert" });
      return;
    }
    sendingRef.current = true;
    const batch = draft;
    // only clear what went out, the waiter may have tapped more while it was sending
    const sent = new Set(batch.map((d) => d.id));
    const count = draftCount;
    inflightRef.current = sent;
    setInflight(sent);
    setSending(true);
    setProblem(null);
    try {
      const round = { type: "send", tabId, lines: batch };
      // lines have their own ids, so a second try after a lost reply can't order twice
      await act(round).catch((e) => {
        if (e instanceof ActError) throw e;
        return new Promise((ok) => setTimeout(ok, 1500)).then(() => act(round));
      });
      if (alive.current) setDraft((cur) => cur.filter((d) => !sent.has(d.id)));
      else {
        try {
          writeDraft(
            key,
            draftRef.current.filter((d) => !sent.has(d.id)),
          );
        } catch (e) {
          console.warn("draft not cleared after send", e);
        }
      }
      toast(`ပို့ပြီးပြီ · ${count} ခု`, { icon: "send", sound: "sent" });
    } catch (e) {
      let msg = "လိုင်းပြတ်နေတယ်။ အော်ဒါ မပို့ရသေးဘူး။ ပြန်နှိပ်ပါ";
      if (e instanceof ActError && e.code === "sold_out") msg = `ကုန်သွားပြီ: ${(e.extra as string[]).join("၊ ")}။ ဖယ်ပြီး ပြန်ပို့ပါ`;
      else if (e instanceof ActError && e.code === "tab_closed") msg = "ဒီစားပွဲ ပိတ်သွားပြီ။ အောက်က အမယ်တွေ မပို့ရသေးဘူး";
      else if (e instanceof ActError) msg = "မပို့ရသေးဘူး။ ပြန်နှိပ်ပါ";
      if (alive.current) {
        setProblem(msg);
        setShowOrder(true);
      }
      toast("မပို့ရသေးဘူး", { kind: "alert" });
    } finally {
      sendingRef.current = false;
      inflightRef.current = noIds;
      if (alive.current) {
        setInflight(noIds);
        setSending(false);
      }
    }
  }

  async function unjoin(t: { id: number; label: string }) {
    const say = (e: unknown) => {
      console.warn("join", e);
      toast("မသွားဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" });
    };
    try {
      await act({ type: "unjoin", tabId, tableId: t.id });
      toast(`စားပွဲ ${t.label} နဲ့ မပေါင်းတော့ဘူး`, { action: { label: "ပြန်ပေါင်း", run: () => void act({ type: "join", tabId, tableId: t.id }).catch(say) } });
    } catch (e) {
      say(e);
    }
  }

  async function split() {
    if (!tab) return;
    const base = tab.label.replace(/[^\d]/g, "");
    const sure = await confirm({
      title: `စားပွဲ ${base} ကို ခွဲမလား`,
      body: "ဝိုင်းတိုင်း အော်ဒါ၊ ဘီလ် သပ်သပ် ရမယ်။ အခု အော်ဒါတွေက ဒီဝိုင်းမှာပဲ ကျန်မယ်။",
      ok: "ခွဲမယ်",
      icon: "split",
    });
    if (!sure) return;
    try {
      const r = await act<{ tabId: number }>({ type: "split", tabId });
      toast("ဝိုင်းအသစ် ဖွင့်ပြီးပြီ");
      router.push(`/tab/${r.tabId}`);
    } catch {
      toast("မခွဲရသေးဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" });
    }
  }

  async function askCancel(line: Line, qty: number) {
    setSelected(null);
    try {
      await act({ type: "askCancel", lineId: line.id, qty });
      if (line.station === "self") toast(`${line.name} ဖျက်ပြီးပြီ`, { icon: "xCircle", kind: "info" });
      else toast("ဖျက်ဖို့ ပြောပြီးပြီ", { icon: "hourglass", kind: "info" });
      return true;
    } catch (e) {
      setProblem(e instanceof ActError && e.code !== "login" ? "ဖျက်လို့ မရတော့ဘူး။ ပေးပြီးသွားပြီ ဒါမှမဟုတ် ဖျက်ပြီးသွားပြီ" : "လိုင်းပြတ်နေတယ်။ ပြန်နှိပ်ပါ");
      toast("ဖျက်လို့ မရဘူး", { kind: "alert" });
      return false;
    }
  }

  async function change(l: Line, p: Picked) {
    const it = l.itemId ? items.get(l.itemId) : undefined;
    if (!it) return true;
    const had = servings(l, l.qty - l.pendingCancel);
    const m = matchOptions(it, l.options);
    // only the count is different, that's an ordinary less or more
    if (m.ok && sameKind({ itemId: it.id, ...p }, { itemId: it.id, optionIds: m.ids, note: l.note ?? "", parcel: l.parcel })) {
      if (p.qty < had) return askCancel(l, l.qty - l.pendingCancel - p.qty * (l.pieces || 1));
      if (p.qty > had) {
        addDraft(it.id, { ...p, qty: p.qty - had });
        toast(`${it.name} ${p.qty - had} ခု ထပ်ထည့်ပြီးပြီ။ ပို့မယ် နှိပ်ပါ`, { icon: "plus", kind: "info" });
      }
      return true;
    }
    try {
      await act({ type: "askChange", lineId: l.id, was: l.qty - l.pendingCancel, to: { id: l.id, itemId: it.id, ...p } });
      if (l.station === "self") toast(`${l.name} ပြောင်းပြီးပြီ`, { icon: "edit", kind: "info" });
      else toast("ပြောင်းဖို့ ပြောပြီးပြီ", { icon: "hourglass", kind: "info" });
      return true;
    } catch (e) {
      // the picker still has the old count in it, so trying again from there can't work
      if (e instanceof ActError && (e.code === "stale" || e.code === "cancel_pending")) {
        setProblem(e.code === "stale" ? "မပြောင်းရသေးဘူး။ အမယ်ကို ပြန်နှိပ်ပြီး ပြန်ပြင်ပါ" : "အရင် ပြောထားတာ အဖြေ မရသေးဘူး။ အဖြေရမှ ပြင်ပါ");
        toast("ပြောင်းလို့ မရသေးဘူး", { kind: "alert" });
        return true;
      }
      const sold = e instanceof ActError && e.code === "sold_out";
      setProblem(
        sold
          ? `ကုန်သွားပြီ: ${(e.extra as string[]).join("၊ ")}`
          : e instanceof ActError && e.code !== "login"
            ? "ပြောင်းလို့ မရတော့ဘူး။ ပေးပြီးသွားပြီ ဒါမှမဟုတ် ဖျက်ပြီးသွားပြီ"
            : "လိုင်းပြတ်နေတယ်။ ပြန်နှိပ်ပါ",
      );
      toast("ပြောင်းလို့ မရဘူး", { kind: "alert" });
      return false;
    }
  }

  // one more of a sent line. choices are matched by name, and if one of them was renamed,
  // removed or ran out the waiter is asked instead of getting a guess
  function oneMore(l: Line) {
    setSelected(null);
    const it = l.itemId ? items.get(l.itemId) : undefined;
    if (!it || itemOut(it)) {
      toast("ကုန်သွားပြီ", { kind: "alert" });
      return;
    }
    const m = matchOptions(it, l.options);
    const start = { optionIds: m.ids, note: l.note ?? "", qty: 1, parcel: l.parcel };
    if (m.ok) addDraft(it.id, start);
    else setPicking({ item: it, start, warning: "အရင်ရွေးထားတာ မရှိတော့ဘူး။ ပြန်ရွေးပါ" });
  }

  function moved(m: Moved) {
    setSheet(null);
    const undo = m.undo;
    toast(m.msg, {
      action: undo
        ? {
            label: m.undoLabel ?? "ပြန်ရွှေ့",
            run: () => void undo().catch(() => toast("မသွားဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" })),
          }
        : undefined,
    });
    if (!m.path) return;
    merged.current = true;
    // this table is gone after a merge, so what wasn't sent goes along to the table it joined
    if (draft.length > 0) {
      const target = `draft:${me.id}:${m.path.replace("/tab/", "")}`;
      try {
        const there = parseSaved(localStorage.getItem(target)).lines;
        writeDraft(target, [...there, ...draft]);
        setDraft([]);
      } catch (e) {
        console.warn("draft not carried over", e);
        toast("မပို့ရသေးတာတွေ ပါမလာဘူး။ ပြန်ထည့်ပါ", { kind: "alert" });
      }
    }
    router.replace(m.path);
  }

  const draftTotal = draft.reduce((s, d) => {
    const it = items.get(d.itemId);
    return it ? s + unitPrice(d, it) * d.qty : s;
  }, 0);
  const sentTotal = tab?.lines.filter((l) => l.status !== "cancelled").reduce((s, l) => s + l.unitPrice * l.qty, 0) ?? 0;
  const late = tab ? tab.lines.some((l) => l.status === "queued" && minutes(l.createdAt, now) >= LATE.kitchen) : false;
  const byRound = (list: Line[]) => {
    const out = new Map<number, Line[]>();
    for (const l of list) out.set(l.round, [...(out.get(l.round) ?? []), l]);
    return out;
  };
  const sent = tab?.lines ?? [];
  const waits = (l: Line) => l.status === "queued" || l.status === "ready";
  // what still has to reach the table goes on top, and of those the ones ready to carry first
  const toGo = byRound(sent.filter(waits).sort((a, b) => a.round - b.round || Number(b.status === "ready") - Number(a.status === "ready")));
  const done = byRound(sent.filter((l) => l.status === "served"));
  const dead = sent.filter((l) => l.status === "cancelled");
  const lastRound = Math.max(0, ...sent.map((l) => l.round));

  const head = (round: number, again = true) => {
    const lines = sent.filter((l) => l.round === round);
    return (
      <RoundHead
        round={round}
        latest={round === lastRound && lines.length < sent.length}
        onRepeat={again && lines.some((l) => l.status !== "cancelled" && l.qty - l.pendingCancel > 0) ? () => repeat(lines) : undefined}
      />
    );
  };
  const sentLine = (l: Line) => (
    <SentLine
      key={l.id}
      l={l}
      now={now}
      open={selected === l.id}
      onTap={() => setSelected(selected === l.id ? null : l.id)}
      // a plate at a time, so what's left is always whole plates
      onLess={() => askCancel(l, l.pieces || 1)}
      onMore={() => oneMore(l)}
      onChange={() => {
        const it = l.itemId ? items.get(l.itemId) : undefined;
        if (it)
          setPicking({
            item: it,
            replace: l,
            start: { optionIds: matchOptions(it, l.options).ids, note: l.note ?? "", qty: servings(l, l.qty - l.pendingCancel), parcel: l.parcel },
            hint: l.station === "self" ? undefined : "မလုပ်ရသေးရင် ပြောင်းမယ်။ လုပ်ပြီးသားဆိုရင် အရင်အတိုင်း ကျန်မယ်။",
          });
        setSelected(null);
      }}
      onCancel={() => setSheet({ cancel: l })}
    />
  );
  const typingRow = typing ? draft.find((d) => d.id === typing) : undefined;

  return (
    <main className="grid h-full grid-cols-1 grid-rows-[minmax(0,1fr)] pb-[76px] md:grid-cols-[minmax(0,1fr)_minmax(340px,42vw)] md:grid-rows-1 md:pb-0 lg:grid-cols-[minmax(260px,23vw)_minmax(0,1fr)_minmax(340px,31vw)]">
      <Offline online={online} />
      <ReadyColumn ready={data?.ready} decided={data?.decided} active="tab" />

      <section className={`${showOrder ? "hidden" : "flex"} min-h-0 min-w-0 flex-col md:flex`}>
        {/* a phone shows only the menu here, so it has to say which table this is and how to get out */}
        <div className="flex items-center gap-3 border-b border-line bg-white px-3 py-1.5 md:hidden">
          <Link href="/tables" className="flex min-h-12 shrink-0 items-center gap-1 rounded bg-canvas pr-3 pl-2 font-semibold whitespace-nowrap">
            <Icon name="back" size={22} />
            ပြန်
          </Link>
          {tab && <TableBadge label={tab.label} kind={tab.kind} />}
          <b className="truncate text-lg">{tab ? tableName(tab.label, tab.kind) : ""}</b>
        </div>
        <CategoryStrip cats={menu?.categories ?? []} cat={cat} counts={perCat} onPick={setCat} />
        <ItemGrid items={shown} counts={perItem} onTap={tapItem} />
      </section>

      <section className={`${showOrder ? "flex" : "hidden"} min-h-0 min-w-0 flex-col border-t border-line bg-white md:flex md:border-t-0 md:border-l`}>
        <div className="border-b border-line px-3 py-2.5">
          <div className="flex items-center gap-3">
            <Link
              href="/tables"
              className="flex min-h-14 shrink-0 items-center gap-1 rounded bg-canvas pr-3 pl-2 font-semibold whitespace-nowrap"
              aria-label="စားပွဲတွေ"
            >
              <Icon name="back" size={24} />
              ပြန်
            </Link>
            {tab && <TableBadge label={tab.label} kind={tab.kind} size="lg" />}
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-xl leading-[1.8] font-bold">{tab ? tableName(tab.label, tab.kind) : ""}</h1>
              {tab && (
                <span className={`num flex items-center gap-1.5 font-semibold whitespace-nowrap ${late ? "text-late" : "text-mut"}`}>
                  <Icon name="clock" size={17} />
                  ထိုင်တာ {sat(tab.openedAt, now)}
                </span>
              )}
            </div>
          </div>
          {tab?.note && (
            <p className="mt-2 flex items-center gap-1.5 rounded bg-note-light px-2.5 py-0.5 leading-[1.8] font-semibold text-note">
              <Icon name="note" size={17} />
              {tab.note}
            </p>
          )}
          {tab?.joined.map((t) => (
            <p key={t.id} className="mt-2 flex items-center gap-1.5 rounded border border-line2 pl-2.5 leading-[1.8] font-semibold">
              <Icon name="merge" size={17} className="shrink-0" />
              <span className="min-w-0 flex-1">စားပွဲ {t.label} နဲ့ ပေါင်းထားတယ်</span>
              <button onClick={() => unjoin(t)} className="min-h-12 shrink-0 border-l border-line2 px-3 whitespace-nowrap">
                မပေါင်းတော့ဘူး
              </button>
            </p>
          ))}
          <div className={`mt-2.5 grid gap-1.5 ${tab?.kind === "table" ? "grid-cols-4" : "grid-cols-3"}`}>
            <HeadBtn icon="move" onClick={() => setSheet("move")}>
              ရွှေ့
            </HeadBtn>
            <HeadBtn icon="merge" onClick={() => setSheet("merge")}>
              ပေါင်း
            </HeadBtn>
            {tab?.kind === "table" && (
              <HeadBtn icon="split" onClick={split} disabled={!tab.canSplit}>
                ခွဲ
              </HeadBtn>
            )}
            <HeadBtn icon="note" onClick={() => setSheet("note")}>
              မှတ်ချက်
            </HeadBtn>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {/* newest on top, all the way down. what someone comes back to check is what was ordered last */}
          {draft.length > 0 && (
            <p className="flex justify-between bg-canvas px-4 py-1.5 text-[15px] leading-[1.8] font-bold text-brand-dark">
              <span className="flex items-center gap-1.5">
                <Icon name="send" size={16} />
                အသစ် · မပို့ရသေး
              </span>
              <span className="num">{draftCount} ခု</span>
            </p>
          )}
          {draft.map((d) => (
            <DraftRow
              key={d.id}
              d={d}
              item={items.get(d.itemId)}
              out={outDraft.has(d.id)}
              frozen={inflight.has(d.id)}
              onMinus={() => (d.qty > 1 ? setDraft((cur) => setQty(cur, d.id, d.qty - 1, newId)) : removeDraft(d))}
              onPlus={() => setDraft((cur) => setQty(cur, d.id, d.qty + 1, newId))}
              onQty={() => setTyping(d.id)}
              onEdit={() => {
                const it = items.get(d.itemId);
                if (it) setPicking({ item: it, draftId: d.id });
              }}
              onRemove={() => removeDraft(d)}
            />
          ))}

          {tab && tab.lines.length > 0 && (
            <p className="flex justify-between gap-2 px-4 pt-3 pb-1 text-[15px] leading-[1.8] font-semibold text-mut">
              <span>ပို့ပြီးသား · နှိပ်ရင် ပြင်လို့ရ</span>
              <span className="num whitespace-nowrap">{kyat(sentTotal)}</span>
            </p>
          )}
          {[...toGo].reverse().map(([round, lines]) => (
            <div key={round}>
              {head(round)}
              {lines.map(sentLine)}
            </div>
          ))}
          {done.size > 0 && (
            <p className="flex items-center gap-1.5 border-t-4 border-line px-4 pt-3 pb-1 text-[15px] leading-[1.8] font-semibold text-mut">
              <Icon name="checkCircle" size={17} />
              ပေးပြီးသား
            </p>
          )}
          {[...done].reverse().map(([round, lines]) => (
            <div key={round}>
              {head(round, !toGo.has(round))}
              {lines.map(sentLine)}
            </div>
          ))}
          {dead.length > 0 && <div className="border-t-4 border-line">{dead.map(sentLine)}</div>}

          {tab && tab.lines.length === 0 && draft.length === 0 && (
            <div className="flex flex-col items-center gap-2 px-6 py-12 text-center text-mut">
              <Icon name="plus" size={32} className="text-faint" />
              မီနူးကနေ နှိပ်ပြီး ထည့်ပါ
            </div>
          )}
        </div>

        {problem && (
          <button
            onClick={() => setProblem(null)}
            className="anim-in mx-3 mb-2 flex items-start gap-2 rounded bg-alert px-3 py-2 text-left leading-[1.8] font-semibold text-white"
          >
            <Icon name="alert" size={20} className="mt-1 shrink-0" />
            <span className="flex-1">{problem}</span>
            <Icon name="x" size={18} className="mt-1 shrink-0 opacity-70" />
          </button>
        )}
        {stuck && (
          <div className="mx-3 mb-2 rounded bg-alert px-3 py-2 leading-[1.8] font-semibold text-white">
            ဒီစားပွဲ ပိတ်သွားပြီ ဒါမှမဟုတ် ပေါင်းသွားပြီ။ အောက်က အမယ်တွေ မပို့ရသေးဘူး။ ဘယ်စားပွဲလဲ မေးပြီး အော်ဒါ ပြန်ယူပါ
            <button onClick={() => setDraft([])} className="mt-2 flex min-h-12 items-center rounded bg-white px-4 whitespace-nowrap text-ink">
              ဖယ်ပြီး ထွက်မယ်
            </button>
          </div>
        )}
        {outDraft.size > 0 && !stuck && (
          <div className="mx-3 mb-2 flex flex-wrap items-center gap-2 rounded bg-alert px-3 py-2 leading-[1.8] font-semibold text-white">
            <span className="min-w-0 flex-1">ကုန်တာ ပါနေတယ်။ ဖယ်ပြီးမှ ပို့ပါ</span>
            <button onClick={dropOut} className="flex min-h-12 items-center gap-1.5 rounded bg-white px-4 whitespace-nowrap text-ink">
              <Icon name="trash" size={18} />
              ဖယ်မယ်
            </button>
          </div>
        )}
        <div className="border-t border-line px-3 pt-2 pb-3">
          <div className="hidden md:block">
            <div className="flex items-baseline justify-between gap-2 px-1 pb-2">
              <span className="text-mut">စုစုပေါင်း</span>
              <b className="num text-xl whitespace-nowrap">{kyat(sentTotal + draftTotal)} ကျပ်</b>
            </div>
            <button
              onClick={send}
              disabled={!draft.length || sending || stuck}
              className="flex min-h-16 w-full items-center justify-center gap-2.5 rounded bg-brand text-xl font-bold whitespace-nowrap text-white transition-colors disabled:bg-line disabled:text-faint"
            >
              <Icon name={sending ? "hourglass" : "send"} size={24} />
              {sending ? "ပို့နေတယ်..." : draft.length ? `ပို့မယ် · ${draftCount} ခု` : "ပို့စရာ မရှိသေးဘူး"}
            </button>
          </div>
          <div className="flex flex-col gap-2 md:mt-2">
            {!me.canClose && !draft.length && tab && tab.lines.every((l) => l.status === "cancelled") && (
              <button
                onClick={() => pay(tab, null, 0)}
                disabled={closing}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded border border-line2 font-semibold whitespace-nowrap"
              >
                <Icon name="x" size={20} />
                စားပွဲ လွတ်ပြီ
              </button>
            )}
            {me.canClose && !draft.length && tab && (
              <button
                onClick={() => setPaying(true)}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded border-2 border-ink font-bold whitespace-nowrap transition-transform active:scale-[0.98]"
              >
                <Icon name="cash" size={22} />
                ငွေရှင်းမယ်
              </button>
            )}
          </div>
        </div>
      </section>

      <div className="fixed inset-x-0 bottom-0 z-20 flex gap-2 border-t border-line bg-white py-2 pr-2 pl-36 md:hidden">
        <button
          onClick={() => setShowOrder((v) => !v)}
          className="flex min-h-14 min-w-0 flex-1 items-center justify-center gap-2 rounded bg-canvas px-2 font-semibold whitespace-nowrap transition-transform active:scale-[0.98]"
        >
          <Icon name={showOrder ? "menu" : "list"} size={22} />
          {showOrder ? (
            "မီနူး"
          ) : (
            <span className="num flex flex-col text-left text-[15px] leading-[1.8]">
              <span>{draftCount > 0 ? `${draftCount} ခု` : "အော်ဒါ"}</span>
              <b>{kyat(sentTotal + draftTotal)}</b>
            </span>
          )}
        </button>
        {draft.length > 0 && (
          <button
            onClick={send}
            disabled={sending || stuck}
            className="flex min-h-14 shrink-0 items-center justify-center gap-2 rounded bg-brand px-5 text-lg font-bold whitespace-nowrap text-white transition-transform active:scale-[0.98] disabled:bg-line disabled:text-faint"
          >
            <Icon name={sending ? "hourglass" : "send"} size={22} />
            {sending ? "ပို့နေတယ်" : "ပို့မယ်"}
          </button>
        )}
      </div>

      {paying && tab && (
        <PaySheet
          canAnswer={me.role === "cashier" || me.role === "owner"}
          tab={tab}
          methods={data?.methods ?? []}
          cashNotes={data?.cashNotes ?? true}
          busy={closing}
          onPay={(m, total) => pay(tab, m, total)}
          onClose={() => setPaying(false)}
        />
      )}

      {picking && menu && (
        <Picker
          item={picking.item}
          quickNotes={notesFor(picking.item)}
          parcelByDefault={!!parcelByDefault}
          start={picking.draftId ? draft.find((d) => d.id === picking.draftId) : picking.start}
          warning={picking.warning}
          hint={picking.hint}
          confirmLabel={picking.draftId ? "ပြင်မယ်" : picking.replace ? "ပြောင်းမယ်" : "ထည့်မယ်"}
          onClose={() => setPicking(null)}
          onDone={async (p) => {
            const was = picking;
            setPicking(null);
            if (was.replace) {
              // didn't go through, open it again with what the waiter picked so they can tap again
              if (!(await change(was.replace, p))) setPicking({ ...was, start: p });
              return;
            }
            addDraft(was.item.id, p, was.draftId);
          }}
        />
      )}

      {typingRow && (
        <QtySheet
          name={items.get(typingRow.itemId)?.name}
          value={typingRow.qty}
          onClose={() => setTyping(null)}
          onDone={(n) => {
            setDraft((cur) => setQty(cur, typingRow.id, n, newId));
            setTyping(null);
          }}
        />
      )}

      {sheet && typeof sheet === "object" && (
        <CancelSheet
          line={{ ...sheet.cancel, qty: servings(sheet.cancel, sheet.cancel.qty), pendingCancel: servings(sheet.cancel, sheet.cancel.pendingCancel) }}
          onClose={() => setSheet(null)}
          onAsk={(q) => askCancel(sheet.cancel, q * (sheet.cancel.pieces || 1)).then(() => setSheet(null))}
        />
      )}
      {(sheet === "move" || sheet === "merge") && tab && (
        <TablePick mode={sheet} tab={tab} hasDraft={draft.length > 0} onClose={() => setSheet(null)} onDone={moved} />
      )}
      {sheet === "note" && tab && (
        <NoteSheet
          tab={tab}
          onClose={() => setSheet(null)}
          onSaved={(cleared) => {
            setSheet(null);
            toast(cleared ? "မှတ်ချက် ဖယ်ပြီးပြီ" : "မှတ်ချက် သိမ်းပြီးပြီ", {
              icon: "note",
            });
          }}
        />
      )}
    </main>
  );
}
