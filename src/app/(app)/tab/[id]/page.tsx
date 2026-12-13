"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Chips } from "@/components/chips";
import { Icon, type IconName } from "@/components/icons";
import { useMe } from "@/components/me";
import { Offline } from "@/components/offline";
import { ReadyColumn, TableBadge } from "@/components/ready-column";
import { Sheet } from "@/components/sheet";
import { StatusPill } from "@/components/status";
import { useFeedback } from "@/components/toast";
import { act, ActError, newId, useClient, useLive, useNow } from "@/lib/live";
import { clock, kyat, LATE, minutes, tableName } from "@/lib/my";
import type { BoardTable, Decision, Line, Menu, MenuItem, ReadyLine, TabView } from "@/lib/views";
import { Picker, type Picked } from "./picker";

type Draft = { id: string; itemId: number; qty: number; optionIds: number[]; note: string; parcel: boolean };

const POPULAR = -1;

function sameKind(a: Omit<Draft, "id" | "qty">, b: Omit<Draft, "id" | "qty">) {
  return (
    a.itemId === b.itemId &&
    a.note === b.note &&
    !!a.parcel === !!b.parcel &&
    [...a.optionIds].sort().join() === [...b.optionIds].sort().join()
  );
}

// sold out as a whole, or every choice of a pick-one question is gone
function itemOut(i: MenuItem) {
  return i.soldOut || i.groups.some((g) => !g.multi && g.options.every((o) => o.soldOut));
}

export default function TabPage() {
  const tabId = Number(useParams<{ id: string }>().id);
  // the draft comes out of localStorage, so only render on the tablet
  if (!useClient()) return null;
  return <Order key={tabId} tabId={tabId} />;
}

function Order({ tabId }: { tabId: number }) {
  const router = useRouter();
  const me = useMe();
  const now = useNow();
  const { toast, confirm } = useFeedback();
  const { data, online, gone } = useLive<{ tab: TabView; ready: ReadyLine[]; decided: Decision[] }>(`/api/view?v=tab&id=${tabId}`);
  const { data: menu } = useLive<Menu>("/api/view?v=menu");

  const [cat, setCat] = useState(POPULAR);
  const key = `draft:${tabId}`;
  const [draft, setDraft] = useState<Draft[]>(() => {
    let saved: Draft[] = [];
    try {
      saved = JSON.parse(localStorage.getItem(key) ?? "[]");
    } catch (e) {
      console.warn("bad draft thrown away", e);
    }
    // drafts saved before parcel existed have no flag, treat those as dine in
    return Array.isArray(saved) ? saved.map((d) => ({ ...d, parcel: !!d.parcel })) : [];
  });
  const [picking, setPicking] = useState<{ item: MenuItem; draftId?: string; replace?: Line } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [sheet, setSheet] = useState<null | "move" | "merge" | "note" | { cancel: Line }>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // the draft lives on the tablet until the server takes it, so a reload
  // or a dropped connection never loses what the waiter typed in
  useEffect(() => {
    if (draft.length) localStorage.setItem(key, JSON.stringify(draft));
    else localStorage.removeItem(key);
  }, [draft, key]);

  // someone else closed or merged this table. if nothing is waiting to be sent just leave,
  // otherwise stay so the waiter sees what didn't go out
  const stuck = gone && draft.length > 0;
  useEffect(() => {
    if (gone && !stuck) router.replace("/tables");
  }, [gone, stuck, router]);

  const tab = data?.tab;
  const parcelByDefault = tab?.kind === "takeaway";
  const items = useMemo(() => new Map(menu?.items.map((i) => [i.id, i]) ?? []), [menu]);
  const shown = menu?.items.filter((i) => (cat === POPULAR ? i.popular : i.categoryId === cat)) ?? [];
  const inDraft = (itemId: number) => draft.filter((d) => d.itemId === itemId).reduce((s, d) => s + d.qty, 0);
  const notesFor = (item: MenuItem) => menu?.notes.filter((n) => n.station === item.station).map((n) => n.text) ?? [];
  const draftCount = draft.reduce((s, d) => s + d.qty, 0);

  function addDraft(itemId: number, p: Picked, replaceId?: string) {
    setProblem(null);
    setDraft((cur) => {
      const rest = replaceId ? cur.filter((d) => d.id !== replaceId) : cur;
      const kind = { itemId, optionIds: p.optionIds, note: p.note, parcel: p.parcel };
      const match = rest.find((d) => sameKind(d, kind));
      // any change gets a fresh id, in case the old one already reached the server
      if (match) return rest.map((d) => (d === match ? { ...d, id: newId(), qty: d.qty + p.qty } : d));
      return [...rest, { id: newId(), qty: p.qty, ...kind }];
    });
  }

  function tapItem(item: MenuItem) {
    if (itemOut(item)) return;
    if (item.groups.length === 0) addDraft(item.id, { optionIds: [], note: "", qty: 1, parcel: parcelByDefault });
    else setPicking({ item });
  }

  async function send() {
    if (!draft.length || sending) return;
    setSending(true);
    setProblem(null);
    // only clear what went out, the waiter may have tapped more while it was sending
    const sent = new Set(draft.map((d) => d.id));
    const count = draftCount;
    try {
      await act({ type: "send", tabId, lines: draft });
      setDraft((cur) => cur.filter((d) => !sent.has(d.id)));
      toast(`ပို့ပြီးပြီ · ${count} ခု`, { icon: "send", sound: "sent" });
    } catch (e) {
      let msg = "လိုင်းပြတ်နေတယ်။ အော်ဒါ မပို့ရသေးဘူး၊ ထပ်နှိပ်ပါ";
      if (e instanceof ActError && e.code === "sold_out") msg = `ကုန်သွားပြီ: ${(e.extra as string[]).join("၊ ")}။ ဖယ်ပြီး ပြန်ပို့ပါ`;
      else if (e instanceof ActError && e.code === "tab_closed") msg = "ဒီစားပွဲ ပိတ်သွားပြီ။ အောက်က အမယ်တွေ မပို့ရသေးဘူး";
      else if (e instanceof ActError) msg = "မပို့ရသေးဘူး။ ထပ်နှိပ်ပါ";
      setProblem(msg);
      toast("မပို့ရသေးဘူး", { kind: "alert" });
    } finally {
      setSending(false);
    }
  }

  async function closeTable() {
    if (!tab) return;
    const sure = await confirm({
      title: `${tableName(tab.label, tab.kind)} ပိတ်မှာ သေချာလား`,
      body: (
        <span>
          ပိုက်ဆံ ရှင်းပြီးမှ ပိတ်ပါ။ စုစုပေါင်း <b className="num text-ink">{kyat(sentTotal)} ကျပ်</b>
        </span>
      ),
      ok: "ရှင်းပြီ၊ ပိတ်မယ်",
      icon: "checkCircle",
    });
    if (!sure) return;
    try {
      await act({ type: "close", tabId });
      toast(`${tableName(tab.label, tab.kind)} ပိတ်ပြီးပြီ`, { sound: "ok" });
      router.replace("/tables");
    } catch (e) {
      setProblem(
        e instanceof ActError && e.code === "not_done"
          ? "မပေးရသေးတာ ကျန်သေးတယ်။ အရင် ပေးပါ ဒါမှမဟုတ် ဖျက်ပါ"
          : e instanceof ActError && e.code === "not_allowed"
            ? "စားပွဲပိတ်ခွင့် မရှိဘူး"
            : "မပိတ်ရသေးဘူး။ ပြန်စမ်းပါ",
      );
      toast("မပိတ်ရသေးဘူး", { kind: "alert" });
    }
  }

  async function split() {
    if (!tab) return;
    const base = tab.label.replace(/[^\d]/g, "");
    const sure = await confirm({
      title: `စားပွဲ ${base} ကို ခွဲမလား`,
      body: "ဝိုင်းတစ်ခုစီ အော်ဒါ၊ ဘီလ် သီးသန့် ရမယ်။ အခု အော်ဒါတွေက ဒီဝိုင်းမှာပဲ ကျန်မယ်။",
      ok: "ခွဲမယ်",
      icon: "split",
    });
    if (!sure) return;
    try {
      const r = await act<{ tabId: number }>({ type: "split", tabId });
      toast("ဝိုင်းအသစ် ဖွင့်ပြီးပြီ");
      router.push(`/tab/${r.tabId}`);
    } catch {
      toast("မခွဲရဘူး။ ပြန်စမ်းပါ", { kind: "alert" });
    }
  }

  async function askCancel(line: Line, qty: number) {
    setSelected(null);
    try {
      await act({ type: "askCancel", lineId: line.id, qty });
      toast("ဖျက်ဖို့ ကောင်တာကို ပြောပြီးပြီ", { icon: "hourglass", kind: "info" });
      return true;
    } catch (e) {
      setProblem(
        e instanceof ActError && e.code !== "login" ? "ဖျက်လို့ မရတော့ဘူး။ ပေးပြီးသွားပြီ ဒါမှမဟုတ် ဖျက်ပြီးသွားပြီ" : "လိုင်းပြတ်နေတယ်။ ပြန်စမ်းပါ",
      );
      toast("မဖျက်ရဘူး", { kind: "alert" });
      return false;
    }
  }

  function draftPrice(d: Draft) {
    const it = items.get(d.itemId);
    if (!it) return 0;
    const extra = it.groups.flatMap((g) => g.options).reduce((x, o) => x + (d.optionIds.includes(o.id) ? o.price : 0), 0);
    return (it.price + extra + (d.parcel ? it.parcelExtra : 0)) * d.qty;
  }
  const draftTotal = draft.reduce((s, d) => s + draftPrice(d), 0);
  const sentTotal = tab?.lines.filter((l) => l.status !== "cancelled").reduce((s, l) => s + l.unitPrice * l.qty, 0) ?? 0;
  const late = tab ? tab.lines.some((l) => l.status === "queued" && minutes(l.createdAt, now) >= LATE.kitchen) : false;

  return (
    <main className="grid h-full grid-cols-1 grid-rows-[minmax(0,1fr)_minmax(0,1.1fr)] md:grid-cols-[minmax(0,1fr)_minmax(340px,42vw)] md:grid-rows-1 lg:grid-cols-[minmax(260px,23vw)_minmax(0,1fr)_minmax(340px,31vw)]">
      <Offline online={online} />
      <ReadyColumn ready={data?.ready} decided={data?.decided} active="tab" />

      <section className="flex min-h-0 min-w-0 flex-col">
        <div className="flex flex-wrap gap-2 border-b border-line bg-white px-3 py-2.5">
          {[{ id: POPULAR, name: "လူကြိုက်များ" }, ...(menu?.categories ?? [])].map((c) => (
            <button
              key={c.id}
              onClick={() => setCat(c.id)}
              className={`flex h-12 items-center gap-1.5 rounded px-4 text-[17px] font-semibold whitespace-nowrap transition-colors ${
                cat === c.id ? "bg-ink text-white" : "bg-canvas text-ink"
              }`}
            >
              {c.id === POPULAR && <Icon name="star" size={18} />}
              {c.name}
            </button>
          ))}
        </div>
        <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5 overflow-y-auto p-3 pb-24 lg:pb-3">
          {shown.map((i) => {
            const n = inDraft(i.id);
            const out = itemOut(i);
            const someOut = !out && i.groups.some((g) => g.options.some((o) => o.soldOut));
            return (
              <button
                key={i.id}
                onClick={() => tapItem(i)}
                disabled={out}
                className={`relative flex min-h-[104px] flex-col justify-between rounded p-3 text-left transition-shadow ${
                  out ? "border-2 border-dashed border-line2 bg-transparent" : n ? "bg-white ring-[3px] ring-brand" : "bg-white shadow-[var(--shadow-card)]"
                }`}
              >
                {n > 0 && (
                  <span
                    key={n}
                    className="anim-pop num absolute top-2 right-2 flex h-9 min-w-9 items-center justify-center rounded bg-brand px-2 text-lg font-bold text-white"
                  >
                    {n}
                  </span>
                )}
                <span className={`text-lg leading-[1.7] font-semibold ${n ? "pr-10" : ""} ${out ? "text-faint" : ""}`}>{i.name}</span>
                <span className="flex items-center justify-between gap-1">
                  {out ? (
                    <span className="flex items-center gap-1 font-semibold whitespace-nowrap text-mut">
                      <Icon name="ban" size={17} />
                      ကုန်ပြီ
                    </span>
                  ) : (
                    <span className="num text-mut">{kyat(i.price)}</span>
                  )}
                  {someOut && <span className="text-[14px] whitespace-nowrap text-mut">တချို့ကုန်</span>}
                  {!out && !someOut && i.groups.length > 0 && <Icon name="list" size={18} className="text-faint" />}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="flex min-h-0 min-w-0 flex-col border-t border-line bg-white md:border-t-0 md:border-l">
        <div className="border-b border-line px-3 py-2.5">
          <div className="flex items-center gap-3">
            <Link href="/tables" className="flex h-14 shrink-0 items-center gap-1 rounded bg-canvas pr-3 pl-2 font-semibold whitespace-nowrap" aria-label="စားပွဲတွေ">
              <Icon name="back" size={24} />
              ပြန်
            </Link>
            {tab && <TableBadge label={tab.label} kind={tab.kind} size="lg" />}
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-xl leading-[1.6] font-bold">{tab ? tableName(tab.label, tab.kind) : ""}</h1>
              {tab && (
                <span className={`num flex items-center gap-1.5 font-semibold whitespace-nowrap ${late ? "text-late" : "text-mut"}`}>
                  <Icon name="clock" size={17} />
                  {clock(tab.openedAt, now)}
                </span>
              )}
            </div>
          </div>
          {tab?.note && (
            <p className="mt-2 flex items-center gap-1.5 rounded bg-note-light px-2.5 py-0.5 font-semibold text-note">
              <Icon name="note" size={17} />
              {tab.note}
            </p>
          )}
          <div className={`mt-2.5 grid gap-1.5 ${tab?.kind === "table" ? "grid-cols-4" : "grid-cols-3"}`}>
            <HeadBtn icon="move" onClick={() => setSheet("move")}>
              ရွှေ့
            </HeadBtn>
            <HeadBtn icon="merge" onClick={() => setSheet("merge")}>
              ပေါင်း
            </HeadBtn>
            {tab?.kind === "table" && (
              <HeadBtn icon="split" onClick={split}>
                ခွဲ
              </HeadBtn>
            )}
            <HeadBtn icon="note" onClick={() => setSheet("note")}>
              မှတ်ချက်
            </HeadBtn>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {tab && tab.lines.length > 0 && (
            <p className="flex justify-between gap-2 px-4 pt-3 pb-1 text-[15px] font-semibold text-mut">
              <span>ပို့ပြီးသား · နှိပ်ရင် ပြင်လို့ရ</span>
              <span className="num whitespace-nowrap">{kyat(sentTotal)}</span>
            </p>
          )}
          {tab?.lines.map((l) => (
            <SentLine
              key={l.id}
              l={l}
              open={selected === l.id}
              onTap={() => setSelected(selected === l.id ? null : l.id)}
              onLess={() => askCancel(l, 1)}
              onMore={() => {
                const it = l.itemId ? items.get(l.itemId) : undefined;
                if (!it || itemOut(it)) toast("ကုန်သွားပြီ", { kind: "alert" });
                else addDraft(it.id, { optionIds: optionIdsOf(it, l), note: l.note ?? "", qty: 1, parcel: l.parcel });
                setSelected(null);
              }}
              onChange={() => {
                const it = l.itemId ? items.get(l.itemId) : undefined;
                if (it) setPicking({ item: it, replace: l });
                setSelected(null);
              }}
              onCancel={() => setSheet({ cancel: l })}
            />
          ))}

          {draft.length > 0 && (
            <p className="mt-2 flex justify-between bg-brand-light px-4 py-1.5 text-[15px] font-bold text-brand-dark">
              <span className="flex items-center gap-1.5">
                <Icon name="send" size={16} />
                အသစ် · မပို့ရသေး
              </span>
              <span className="num">{draftCount} ခု</span>
            </p>
          )}
          {draft.map((d) => {
            const it = items.get(d.itemId);
            if (!it) return null;
            const opts = it.groups.flatMap((g) => g.options.map((o) => ({ ...o, group: g.name }))).filter((o) => d.optionIds.includes(o.id));
            return (
              <div key={d.id} className="anim-in flex items-center gap-3 border-b border-line bg-[#fafcf8] px-3 py-2.5">
                <div className="flex shrink-0 items-center overflow-hidden rounded border border-line2 bg-white">
                  <button
                    onClick={() => setDraft((c) => c.flatMap((x) => (x.id !== d.id ? [x] : x.qty > 1 ? [{ ...x, id: newId(), qty: x.qty - 1 }] : [])))}
                    className="flex h-12 w-12 items-center justify-center"
                    aria-label="လျှော့"
                  >
                    {d.qty > 1 ? <Icon name="minus" size={20} /> : <Icon name="trash" size={20} className="text-cancel" />}
                  </button>
                  <span className="num w-9 text-center text-xl font-bold">{d.qty}</span>
                  <button
                    onClick={() => setDraft((c) => c.map((x) => (x.id === d.id ? { ...x, id: newId(), qty: Math.min(99, x.qty + 1) } : x)))}
                    className="flex h-12 w-12 items-center justify-center"
                    aria-label="တိုး"
                  >
                    <Icon name="plus" size={20} />
                  </button>
                </div>
                <button className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => setPicking({ item: it, draftId: d.id })}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px] leading-[1.7] font-semibold">{it.name}</span>
                    <Chips options={opts} note={d.note || null} parcel={d.parcel} />
                  </span>
                  <Icon name="edit" size={18} className="shrink-0 text-faint" />
                </button>
              </div>
            );
          })}

          {tab && tab.lines.length === 0 && draft.length === 0 && (
            <div className="flex flex-col items-center gap-2 px-6 py-12 text-center text-mut">
              <Icon name="plus" size={32} className="text-faint" />
              မီနူးကနေ နှိပ်ပြီး ထည့်ပါ
            </div>
          )}
        </div>

        {problem && (
          <button onClick={() => setProblem(null)} className="anim-in mx-3 mb-2 flex items-start gap-2 rounded bg-alert px-3 py-2 text-left font-semibold text-white">
            <Icon name="alert" size={20} className="mt-1 shrink-0 text-[#ffb27a]" />
            <span className="flex-1">{problem}</span>
            <Icon name="x" size={18} className="mt-1 shrink-0 opacity-70" />
          </button>
        )}
        {stuck && (
          <div className="mx-3 mb-2 rounded bg-alert px-3 py-2 font-semibold text-white">
            ဒီစားပွဲ ပိတ်သွားပြီ ဒါမှမဟုတ် ပေါင်းသွားပြီ။ အောက်က အမယ်တွေ မပို့ရသေးဘူး။ ဘယ်စားပွဲလဲ မေးပြီး အော်ဒါ ပြန်ယူပါ
            <button onClick={() => setDraft([])} className="mt-2 flex h-11 items-center rounded bg-white px-4 whitespace-nowrap text-ink">
              ဖယ်ပြီး ထွက်မယ်
            </button>
          </div>
        )}
        <div className="border-t border-line px-3 pt-2 pb-3">
          <div className="flex items-baseline justify-between gap-2 px-1 pb-2">
            <span className="text-mut">စုစုပေါင်း</span>
            <b className="num text-xl whitespace-nowrap">{kyat(sentTotal + draftTotal)} ကျပ်</b>
          </div>
          <button
            onClick={send}
            disabled={!draft.length || sending || stuck}
            className="flex h-16 w-full items-center justify-center gap-2.5 rounded bg-brand text-xl font-bold whitespace-nowrap text-white transition-colors disabled:bg-line disabled:text-faint"
          >
            <Icon name={sending ? "hourglass" : "send"} size={24} />
            {sending ? "ပို့နေတယ်..." : draft.length ? `ပို့မယ် · ${draftCount} ခု` : "ပို့စရာ မရှိသေးဘူး"}
          </button>
          {me.canClose && !draft.length && tab && (
            <button
              onClick={closeTable}
              className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded border border-line2 font-semibold whitespace-nowrap"
            >
              <Icon name="checkCircle" size={20} />
              ရှင်းပြီ၊ စားပွဲပိတ်မယ်
            </button>
          )}
        </div>
      </section>

      {picking && menu && (
        <Picker
          item={picking.item}
          quickNotes={notesFor(picking.item)}
          parcelByDefault={parcelByDefault}
          start={
            picking.draftId
              ? draft.find((d) => d.id === picking.draftId)
              : picking.replace
                ? {
                    optionIds: optionIdsOf(picking.item, picking.replace),
                    note: picking.replace.note ?? "",
                    qty: picking.replace.qty - picking.replace.pendingCancel,
                    parcel: picking.replace.parcel,
                  }
                : undefined
          }
          warning={picking.replace ? "အဟောင်းကို ဖျက်ဖို့ ကောင်တာကို ပြောမယ်။ အသစ်က ပို့မယ် နှိပ်မှ ရောက်မယ်" : undefined}
          confirmLabel={picking.draftId ? "ပြင်မယ်" : picking.replace ? "ပြောင်းမယ်" : "ထည့်မယ်"}
          onClose={() => setPicking(null)}
          onDone={async (p) => {
            const was = picking;
            setPicking(null);
            if (was.replace) {
              const left = was.replace.qty - was.replace.pendingCancel;
              if (left > 0 && !(await askCancel(was.replace, left))) return;
            }
            addDraft(was.item.id, p, was.draftId);
          }}
        />
      )}

      {sheet && typeof sheet === "object" && (
        <CancelSheet line={sheet.cancel} onClose={() => setSheet(null)} onAsk={(q) => askCancel(sheet.cancel, q).then(() => setSheet(null))} />
      )}
      {(sheet === "move" || sheet === "merge") && tab && (
        <TablePick
          mode={sheet}
          tab={tab}
          onClose={() => setSheet(null)}
          onDone={(msg, path) => {
            setSheet(null);
            toast(msg);
            if (path) router.replace(path);
          }}
        />
      )}
      {sheet === "note" && tab && (
        <NoteSheet
          tab={tab}
          onClose={() => setSheet(null)}
          onSaved={(cleared) => {
            setSheet(null);
            toast(cleared ? "မှတ်ချက် ဖယ်ပြီးပြီ" : "မှတ်ချက် သိမ်းပြီးပြီ", { icon: "note" });
          }}
        />
      )}
    </main>
  );
}

function optionIdsOf(item: MenuItem | undefined, l: Line) {
  if (!item) return [];
  const names = new Set(l.options.map((o) => `${o.group}|${o.name}`));
  return item.groups.flatMap((g) => g.options.filter((o) => names.has(`${g.name}|${o.name}`)).map((o) => o.id));
}

function HeadBtn({ icon, onClick, children }: { icon: IconName; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className="flex h-14 min-w-0 flex-col items-center justify-center rounded bg-canvas px-1 text-[15px] leading-[1.5] font-semibold whitespace-nowrap">
      <Icon name={icon} size={20} className="text-brand-dark" />
      {children}
    </button>
  );
}

function SentLine({
  l,
  open,
  onTap,
  onLess,
  onMore,
  onChange,
  onCancel,
}: {
  l: Line;
  open: boolean;
  onTap: () => void;
  onLess: () => void;
  onMore: () => void;
  onChange: () => void;
  onCancel: () => void;
}) {
  const left = l.qty - l.pendingCancel;
  const canTouch = (l.status === "queued" || l.status === "ready") && left > 0;
  const dead = l.status === "cancelled";
  const done = l.status === "served";

  return (
    <div className={`border-b border-line px-3 py-2.5 transition-colors ${open ? "bg-brand-light" : l.pendingCancel > 0 ? "bg-cancel-light/60" : ""}`}>
      <button onClick={canTouch ? onTap : undefined} className="grid w-full grid-cols-[28px_minmax(0,1fr)_auto] items-start gap-x-2 text-left">
        <span className={`num text-lg font-bold ${dead ? "text-faint line-through" : done ? "font-normal text-mut" : ""}`}>{dead ? 0 : l.qty}</span>
        <span className="min-w-0">
          <span className={`block text-[17px] leading-[1.7] ${dead ? "text-faint line-through" : done ? "text-mut" : "font-semibold"}`}>{l.name}</span>
          {!dead && <Chips options={l.options} note={l.note} parcel={l.parcel} />}
        </span>
        <StatusPill l={l} />
      </button>
      {open && (
        <div className="anim-in mt-2.5 grid grid-cols-4 gap-1.5">
          <Act onClick={onLess} disabled={left < 1} icon="minus">
            တစ်ခုလျှော့
          </Act>
          <Act onClick={onMore} icon="plus">
            တစ်ခုတိုး
          </Act>
          <Act onClick={onChange} icon="edit">
            ပြင်မယ်
          </Act>
          <Act onClick={onCancel} icon="trash" red>
            ဖျက်မယ်
          </Act>
        </div>
      )}
    </div>
  );
}

function Act({ children, red, icon, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { red?: boolean; icon: IconName }) {
  return (
    <button
      {...rest}
      className={`flex h-16 min-w-0 flex-col items-center justify-center rounded border bg-white px-1 text-[15px] leading-[1.5] font-semibold whitespace-nowrap disabled:opacity-40 ${
        red ? "border-cancel/40 text-cancel" : "border-line2"
      }`}
    >
      <Icon name={icon} size={20} />
      <span className="max-w-full truncate">{children}</span>
    </button>
  );
}

function CancelSheet({ line, onClose, onAsk }: { line: Line; onClose: () => void; onAsk: (qty: number) => Promise<void> }) {
  const left = line.qty - line.pendingCancel;
  const [qty, setQty] = useState(left);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet title="ဖျက်မယ်" onClose={onClose} width={500}>
      <p className="text-xl font-semibold">{line.name}</p>
      <Chips options={line.options} note={line.note} parcel={line.parcel} />
      <p className="mt-3 text-mut">ကောင်တာက လက်ခံမှ ဖျက်မယ်။ လုပ်ပြီးသားဆိုရင် ဘီလ်ထဲ ကျန်မယ်။</p>
      <div className="mt-4 flex items-center gap-3">
        {left > 1 && (
          <div className="flex shrink-0 items-center overflow-hidden rounded border border-line2">
            <button onClick={() => setQty(Math.max(1, qty - 1))} className="flex h-14 w-14 items-center justify-center" aria-label="လျှော့">
              <Icon name="minus" />
            </button>
            <span className="num w-12 text-center text-2xl font-bold">{qty}</span>
            <button onClick={() => setQty(Math.min(left, qty + 1))} className="flex h-14 w-14 items-center justify-center" aria-label="တိုး">
              <Icon name="plus" />
            </button>
          </div>
        )}
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onAsk(qty);
            } finally {
              setBusy(false);
            }
          }}
          className="flex h-14 min-w-0 flex-1 items-center justify-center gap-2 rounded bg-cancel px-3 text-lg font-bold whitespace-nowrap text-white disabled:opacity-60"
        >
          <Icon name="trash" size={20} />
          {qty} ခု ဖျက်ဖို့ ပြောမယ်
        </button>
      </div>
    </Sheet>
  );
}

function TablePick({
  mode,
  tab,
  onClose,
  onDone,
}: {
  mode: "move" | "merge";
  tab: TabView;
  onClose: () => void;
  onDone: (msg: string, path: string | null) => void;
}) {
  const { data } = useLive<{ tables: BoardTable[] }>("/api/view?v=board");
  const { confirm } = useFeedback();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const here = tableName(tab.label, tab.kind);
  const list = (data?.tables ?? []).filter((t) =>
    mode === "move" ? !t.tabId && t.kind === "table" : !!t.tabId && t.tabId !== tab.tabId,
  );

  async function pick(t: BoardTable) {
    const there = tableName(`${t.label}${t.part ?? ""}`, t.kind);
    if (mode === "merge") {
      const sure = await confirm({
        title: `${here} ကို ${there} နဲ့ ပေါင်းမလား`,
        body: `${here} ရဲ့ အော်ဒါတွေ ${there} ထဲ ရောက်သွားပြီး ${here} ပိတ်သွားမယ်။`,
        ok: "ပေါင်းမယ်",
        icon: "merge",
      });
      if (!sure) return;
    }
    setBusy(true);
    try {
      if (mode === "move") {
        await act({ type: "move", tabId: tab.tabId, toTableId: t.id });
        onDone(`${there} ကို ရွှေ့ပြီးပြီ`, null);
      } else {
        await act({ type: "merge", tabId: tab.tabId, intoTabId: t.tabId });
        onDone(`${there} နဲ့ ပေါင်းပြီးပြီ`, `/tab/${t.tabId}`);
      }
    } catch (e) {
      setErr(e instanceof ActError && e.code === "table_busy" ? "အဲ့စားပွဲမှာ လူရှိသွားပြီ။ တခြားတစ်ခု ရွေးပါ" : "မရဘူး။ ပြန်စမ်းပါ");
      setBusy(false);
    }
  }

  return (
    <Sheet title={mode === "move" ? `${here} ကို ဘယ်စားပွဲ ရွှေ့မလဲ` : `${here} ကို ဘယ်စားပွဲနဲ့ ပေါင်းမလဲ`} onClose={onClose} width={680}>
      {err && <p className="mb-3 rounded bg-alert px-3 py-2 font-semibold text-white">{err}</p>}
      {data && list.length === 0 && (
        <p className="py-6 text-center text-mut">{mode === "move" ? "လွတ်တဲ့ စားပွဲ မရှိဘူး" : "ပေါင်းစရာ စားပွဲ မရှိဘူး"}</p>
      )}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2.5">
        {list.map((t) => (
          <button
            key={t.tabId ?? `t${t.id}`}
            disabled={busy}
            onClick={() => pick(t)}
            className="num flex h-20 items-center justify-center gap-1 rounded bg-canvas px-2 text-3xl font-bold whitespace-nowrap disabled:opacity-50"
          >
            {t.kind === "takeaway" ? (
              <span className="flex items-center gap-1 text-lg">
                <Icon name="bag" size={18} />
                {t.label}
              </span>
            ) : (
              `${t.label}${t.part ?? ""}`
            )}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

function NoteSheet({ tab, onClose, onSaved }: { tab: TabView; onClose: () => void; onSaved: (cleared: boolean) => void }) {
  const [note, setNote] = useState(tab.note ?? "");
  const [err, setErr] = useState(false);
  async function save(value: string | null) {
    try {
      await act({ type: "note", tabId: tab.tabId, note: value });
      onSaved(value === null);
    } catch {
      setErr(true);
    }
  }
  return (
    <Sheet title="စားပွဲ မှတ်ချက်" onClose={onClose} width={560}>
      <p className="mb-3 text-mut">ဒီမှတ်ချက် ကောင်တာ နှစ်ခုလုံးမှာ ပေါ်မယ်</p>
      <div className="mb-3 flex flex-wrap gap-2">
        {["အတူတူ ချပေး", "ကလေးပါတယ်", "အမြန်လိုတယ်"].map((t) => (
          <button
            key={t}
            onClick={() => setNote(t)}
            className={`h-12 rounded border-2 px-4 font-semibold whitespace-nowrap ${note === t ? "border-note bg-note-light text-note" : "border-line"}`}
          >
            {t}
          </button>
        ))}
      </div>
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        className="w-full rounded border-2 border-line px-3 py-2.5 leading-[1.9] outline-none focus:border-note"
      />
      {err && <p className="mt-3 rounded bg-alert px-3 py-2 font-semibold text-white">မသိမ်းရဘူး။ ပြန်စမ်းပါ</p>}
      <div className="mt-4 flex gap-2">
        {tab.note && (
          <button onClick={() => save(null)} className="flex h-14 items-center gap-2 rounded border border-line2 px-4 font-semibold whitespace-nowrap text-cancel">
            <Icon name="trash" size={18} />
            ဖယ်မယ်
          </button>
        )}
        <button
          onClick={() => save(note.trim() || null)}
          className="flex h-14 flex-1 items-center justify-center gap-2 rounded bg-brand text-lg font-bold whitespace-nowrap text-white"
        >
          <Icon name="check" size={20} />
          သိမ်းမယ်
        </button>
      </div>
    </Sheet>
  );
}
