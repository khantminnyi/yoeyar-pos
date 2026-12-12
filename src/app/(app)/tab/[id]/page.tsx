"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Chips } from "@/components/chips";
import { Icon } from "@/components/icons";
import { useMe } from "@/components/me";
import { Offline } from "@/components/offline";
import { ReadyColumn } from "@/components/ready-column";
import { Sheet } from "@/components/sheet";
import { act, ActError, newId, useClient, useLive, useNow } from "@/lib/live";
import { clock, kyat, LATE, minutes, tableName } from "@/lib/my";
import type { BoardTable, Line, Menu, MenuItem, ReadyLine, TabView } from "@/lib/views";
import { Picker, type Picked } from "./picker";

type Draft = { id: string; itemId: number; qty: number; optionIds: number[]; note: string };

const POPULAR = -1;

function sameKind(a: Omit<Draft, "id" | "qty">, b: Omit<Draft, "id" | "qty">) {
  return a.itemId === b.itemId && a.note === b.note && [...a.optionIds].sort().join() === [...b.optionIds].sort().join();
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
  const { data, online, gone } = useLive<{ tab: TabView; ready: ReadyLine[] }>(`/api/view?v=tab&id=${tabId}`);
  const { data: menu } = useLive<Menu>("/api/view?v=menu");

  const [cat, setCat] = useState(POPULAR);
  const key = `draft:${tabId}`;
  const [draft, setDraft] = useState<Draft[]>(() => JSON.parse(localStorage.getItem(key) ?? "[]"));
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

  const items = useMemo(() => new Map(menu?.items.map((i) => [i.id, i]) ?? []), [menu]);
  const shown = menu?.items.filter((i) => (cat === POPULAR ? i.popular : i.categoryId === cat)) ?? [];
  const inDraft = (itemId: number) => draft.filter((d) => d.itemId === itemId).reduce((s, d) => s + d.qty, 0);
  const notesFor = (item: MenuItem) => menu?.notes.filter((n) => n.station === item.station).map((n) => n.text) ?? [];

  function addDraft(itemId: number, p: Picked, replaceId?: string) {
    setProblem(null);
    setDraft((cur) => {
      const rest = replaceId ? cur.filter((d) => d.id !== replaceId) : cur;
      const kind = { itemId, optionIds: p.optionIds, note: p.note };
      const match = rest.find((d) => sameKind(d, kind));
      if (match) return rest.map((d) => (d === match ? { ...d, id: newId(), qty: d.qty + p.qty } : d));
      return [...rest, { id: newId(), qty: p.qty, ...kind }];
    });
  }

  function tapItem(item: MenuItem) {
    if (item.soldOut) return;
    if (item.groups.length === 0) {
      addDraft(item.id, { optionIds: [], note: "", qty: 1 });
    } else {
      setPicking({ item });
    }
  }

  async function send() {
    if (!draft.length || sending) return;
    setSending(true);
    setProblem(null);
    // only clear what went out, the waiter may have tapped more while it was sending.
    // a line that changes gets a new id, so a resend after a lost reply can't drop the change
    const sent = new Set(draft.map((d) => d.id));
    try {
      await act({ type: "send", tabId, lines: draft });
      setDraft((cur) => cur.filter((d) => !sent.has(d.id)));
    } catch (e) {
      if (e instanceof ActError && e.code === "sold_out") {
        setProblem(`ကုန်သွားပြီ: ${(e.extra as string[]).join("၊ ")}။ ဖယ်ပြီး ပြန်ပို့ပါ`);
      } else if (e instanceof ActError && e.code === "tab_closed") {
        setProblem("ဒီစားပွဲ ပိတ်သွားပြီ။ အောက်က အမယ်တွေ မပို့ရသေးဘူး");
      } else if (e instanceof ActError) {
        setProblem("မပို့ရသေးဘူး။ ထပ်နှိပ်ပါ");
      } else {
        setProblem("လိုင်းပြတ်နေတယ်။ အော်ဒါ မပို့ရသေးဘူး၊ ထပ်နှိပ်ပါ");
      }
    } finally {
      setSending(false);
    }
  }

  async function closeTable() {
    try {
      await act({ type: "close", tabId });
      router.replace("/tables");
    } catch (e) {
      setProblem(e instanceof ActError && e.code === "not_done" ? "မပေးရသေးတာ ကျန်သေးတယ်။ အရင် ပေးပါ ဒါမှမဟုတ် ဖျက်ပါ" : "မပိတ်ရသေးဘူး။ ပြန်စမ်းပါ");
    }
  }

  async function askCancel(line: Line, qty: number) {
    setSelected(null);
    try {
      await act({ type: "askCancel", lineId: line.id, qty });
      return true;
    } catch (e) {
      setProblem(e instanceof ActError && e.code !== "login" ? "ဖျက်လို့ မရတော့ဘူး။ ပေးပြီးသွားပြီ ဒါမှမဟုတ် ပြင်ပြီးသွားပြီ" : "လိုင်းပြတ်နေတယ်။ ပြန်စမ်းပါ");
      return false;
    }
  }

  const tab = data?.tab;
  const draftTotal = draft.reduce((s, d) => {
    const it = items.get(d.itemId);
    if (!it) return s;
    const extra = it.groups.flatMap((g) => g.options).reduce((x, o) => x + (d.optionIds.includes(o.id) ? o.price : 0), 0);
    return s + (it.price + extra) * d.qty;
  }, 0);
  const sentTotal = tab?.lines.filter((l) => l.status !== "cancelled").reduce((s, l) => s + l.unitPrice * l.qty, 0) ?? 0;
  const late = tab ? tab.lines.some((l) => l.status === "queued" && minutes(l.createdAt, now) >= LATE.kitchen) : false;

  return (
    <main className="grid h-full grid-cols-[300px_1fr_360px]">
      <Offline online={online} />
      <ReadyColumn ready={data?.ready ?? []} active="tab" />

      <section className="flex min-h-0 flex-col">
        <div className="flex gap-1 overflow-x-auto border-b border-line bg-white px-3.5 pt-2">
          {[{ id: POPULAR, name: "လူကြိုက်များ" }, ...(menu?.categories ?? [])].map((c) => (
            <button
              key={c.id}
              onClick={() => setCat(c.id)}
              className={`px-3.5 pt-1 pb-2 font-semibold whitespace-nowrap ${
                cat === c.id ? "text-ink shadow-[inset_0_-3px_0_var(--color-brand)]" : "text-mut"
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
        <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-4 gap-2 overflow-y-auto p-3.5">
          {shown.map((i) => {
            const n = inDraft(i.id);
            return (
              <button
                key={i.id}
                onClick={() => tapItem(i)}
                disabled={i.soldOut}
                className={`relative flex min-h-[84px] flex-col justify-between rounded border px-3 py-2 text-left ${
                  i.soldOut
                    ? "border-dashed border-line2 bg-canvas"
                    : n
                      ? "border-brand bg-white shadow-[inset_0_0_0_1px_var(--color-brand)]"
                      : "border-line bg-white active:bg-brand-light"
                }`}
              >
                {n > 0 && (
                  <span className="num absolute top-2 right-2 flex h-[26px] min-w-[26px] items-center justify-center rounded-sm bg-brand px-1.5 text-[14px] font-bold text-white">
                    {n}
                  </span>
                )}
                <span className={`text-base leading-[1.7] font-semibold ${n ? "pr-8" : ""} ${i.soldOut ? "text-[#a6aa9f]" : ""}`}>{i.name}</span>
                {i.soldOut ? (
                  <span className="flex items-center gap-1 text-[13px] font-semibold text-ink"><Icon name="ban" size={13} />ကုန်ပြီ</span>
                ) : (
                  <span className="num text-[14px] text-mut">{kyat(i.price)}</span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      <section className="flex min-h-0 flex-col border-l border-line bg-white">
        <div className="border-b border-line px-4 pt-2.5 pb-2.5">
          <div className="flex items-baseline justify-between">
            <h1 className="text-2xl font-bold">{tab ? tableName(tab.label, tab.kind) : ""}</h1>
            {tab && (
              <span className={`num flex items-center gap-1.5 font-bold ${late ? "text-late" : "text-mut"}`}>
                <Icon name="clock" size={16} />
                {clock(tab.openedAt, now)}
              </span>
            )}
          </div>
          {tab?.note && <p className="mt-0.5 rounded-sm bg-note-light px-2 text-[14px] font-semibold text-note">{tab.note}</p>}
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            <HeadBtn icon="move" onClick={() => setSheet("move")}>
              စားပွဲရွှေ့
            </HeadBtn>
            <HeadBtn icon="merge" onClick={() => setSheet("merge")}>
              စားပွဲပေါင်း
            </HeadBtn>
            <HeadBtn icon="note" onClick={() => setSheet("note")}>
              မှတ်ချက်
            </HeadBtn>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {tab && tab.lines.length > 0 && (
            <p className="flex justify-between px-4 pt-2.5 pb-0.5 text-[13px] text-mut">
              <span>ပို့ပြီးသား</span>
              <span className="num">{kyat(sentTotal)}</span>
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
                if (l.itemId) addDraft(l.itemId, { optionIds: optionIdsOf(items.get(l.itemId), l), note: l.note ?? "", qty: 1 });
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
            <p className="flex justify-between px-4 pt-3 pb-0.5 text-[13px] text-mut">
              <span>အသစ်</span>
              <span className="num">{draft.reduce((s, d) => s + d.qty, 0)} ခု</span>
            </p>
          )}
          {draft.map((d) => {
            const it = items.get(d.itemId);
            if (!it) return null;
            const opts = it.groups.flatMap((g) => g.options.map((o) => ({ ...o, group: g.name }))).filter((o) => d.optionIds.includes(o.id));
            return (
              <div key={d.id} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-2.5 border-b border-line px-4 py-2">
                <div className="flex items-center rounded border border-line2">
                  <button
                    onClick={() => setDraft((c) => c.flatMap((x) => (x.id !== d.id ? [x] : x.qty > 1 ? [{ ...x, id: newId(), qty: x.qty - 1 }] : [])))}
                    className="flex h-9 w-8 items-center justify-center"
                    aria-label="လျှော့"
                  >
                    {d.qty > 1 ? <Icon name="minus" size={16} /> : <Icon name="trash" size={16} className="text-cancel" />}
                  </button>
                  <span className="num w-8 border-x border-line2 text-center leading-9 font-bold">{d.qty}</span>
                  <button
                    onClick={() => setDraft((c) => c.map((x) => (x.id === d.id ? { ...x, id: newId(), qty: x.qty + 1 } : x)))}
                    className="flex h-9 w-8 items-center justify-center"
                    aria-label="တိုး"
                  >
                    <Icon name="plus" size={16} />
                  </button>
                </div>
                <button className="min-w-0 text-left" onClick={() => setPicking({ item: it, draftId: d.id })}>
                  <span className="block leading-[1.7] font-semibold">{it.name}</span>
                  <Chips options={opts} note={d.note || null} />
                </button>
                <Icon name="edit" size={16} className="text-mut" />
              </div>
            );
          })}

          {tab && tab.lines.length === 0 && draft.length === 0 && (
            <p className="px-6 py-10 text-center text-mut">ဘယ်ဘက် မီနူးကနေ နှိပ်ပြီး ထည့်ပါ</p>
          )}
        </div>

        {problem && <p className="mx-4 mb-2 rounded bg-alert px-3 py-2 text-[14px] font-semibold text-white">{problem}</p>}
        {stuck && (
          <div className="mx-4 mb-2 rounded bg-alert px-3 py-2 text-[14px] font-semibold text-white">
            ဒီစားပွဲ ပိတ်သွားပြီ ဒါမှမဟုတ် ပေါင်းသွားပြီ။ အောက်က အမယ်တွေ မပို့ရသေးဘူး။ ဘယ်စားပွဲလဲ မေးပြီး အော်ဒါ ပြန်ယူပါ
            <button onClick={() => setDraft([])} className="mt-1.5 block rounded bg-white px-3 py-1 text-ink">
              ဖယ်ပြီး ထွက်မယ်
            </button>
          </div>
        )}
        <div className="flex justify-between border-t border-line px-4 py-2.5">
          <span>စုစုပေါင်း</span>
          <b className="num text-[17px]">{kyat(sentTotal + draftTotal)} ကျပ်</b>
        </div>
        <button
          onClick={send}
          disabled={!draft.length || sending}
          className="mx-4 mb-3.5 flex items-center justify-center gap-2 rounded bg-brand py-2.5 text-lg font-bold text-white disabled:bg-line2"
        >
          <Icon name="send" size={22} />
          {sending ? "ပို့နေတယ်..." : draft.length ? `ပို့မယ် · ${draft.reduce((s, d) => s + d.qty, 0)} ခု` : "ပို့မယ်"}
        </button>
        {(me.role === "cashier" || me.role === "owner") && !draft.length && (
          <button onClick={closeTable} className="mx-4 -mt-1.5 mb-3.5 flex items-center justify-center gap-2 rounded border border-line2 py-2 font-semibold">
            <Icon name="checks" size={18} />
            ရှင်းပြီ၊ စားပွဲပိတ်မယ်
          </button>
        )}
      </section>

      {picking && menu && (
        <Picker
          item={picking.item}
          quickNotes={notesFor(picking.item)}
          start={
            picking.draftId
              ? draft.find((d) => d.id === picking.draftId)
              : picking.replace
                ? { optionIds: optionIdsOf(picking.item, picking.replace), note: picking.replace.note ?? "", qty: picking.replace.qty - picking.replace.pendingCancel }
                : undefined
          }
          warning={picking.replace ? "အဟောင်းကို ဖျက်ဖို့ ကောင်တာကို ပြောမယ်။ အသစ်က ပို့မယ် နှိပ်မှ ရောက်မယ်" : undefined}
          confirmLabel={picking.draftId ? "ပြင်မယ်" : picking.replace ? "ပြောင်းမယ်" : "ထည့်မယ်"}
          onClose={() => setPicking(null)}
          onDone={async (p) => {
            if (picking.replace) {
              const left = picking.replace.qty - picking.replace.pendingCancel;
              if (left > 0 && !(await askCancel(picking.replace, left))) return setPicking(null);
            }
            addDraft(picking.item.id, p, picking.draftId);
            setPicking(null);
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
          onDone={(path) => {
            setSheet(null);
            if (path) router.replace(path);
          }}
        />
      )}
      {sheet === "note" && tab && <NoteSheet tab={tab} onClose={() => setSheet(null)} />}
    </main>
  );
}

function optionIdsOf(item: MenuItem | undefined, l: Line) {
  if (!item) return [];
  const names = new Set(l.options.map((o) => `${o.group}|${o.name}`));
  return item.groups.flatMap((g) => g.options.filter((o) => names.has(`${g.name}|${o.name}`)).map((o) => o.id));
}

function HeadBtn({ icon, onClick, children }: { icon: "move" | "merge" | "note"; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className="flex items-center justify-center gap-1.5 rounded border border-line2 py-0.5 text-[14px] font-semibold">
      <Icon name={icon} size={16} className="text-brand-dark" />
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

  let status: React.ReactNode;
  if (l.pendingCancel > 0) {
    status = (
      <span className="flex items-center gap-1 text-cancel">
        <Icon name="bell" size={15} />
        {l.pendingCancel < l.qty ? `${l.pendingCancel} ခု ` : ""}ဖျက်ဖို့ စောင့်နေ
      </span>
    );
  } else if (l.status === "queued") {
    status = (
      <span className="flex items-center gap-1 text-wait">
        <Icon name="hourglass" size={15} />
        စောင့်နေ
      </span>
    );
  } else if (l.status === "ready") {
    status = (
      <span className="flex items-center gap-1 text-ready">
        <Icon name="tray" size={15} />
        ရပြီ
      </span>
    );
  } else if (l.status === "served") {
    status = (
      <span className="flex items-center gap-1 font-normal text-mut">
        <Icon name="checks" size={15} />
        ပေးပြီး
      </span>
    );
  } else {
    status = (
      <span className="flex items-center gap-1 text-cancel">
        <Icon name="x" size={15} />
        ဖျက်ပြီး
      </span>
    );
  }

  return (
    <div
      className={`border-b border-line px-4 py-2 ${open ? "bg-brand-light" : l.pendingCancel > 0 ? "bg-cancel-light" : ""}`}
    >
      <button onClick={canTouch ? onTap : undefined} className="grid w-full grid-cols-[26px_1fr_auto] items-start gap-x-2 text-left">
        <span className={`num font-bold ${dead ? "text-cancel line-through" : l.status === "served" ? "font-normal text-mut" : ""}`}>
          {dead ? 0 : l.qty}
        </span>
        <span className="min-w-0">
          <span className={`block leading-[1.7] ${dead ? "text-cancel line-through" : l.status === "served" ? "text-mut" : "font-semibold"}`}>
            {l.name}
          </span>
          {!dead && <Chips options={l.options} note={l.note} />}
        </span>
        <span className="text-[13px] leading-[1.8] font-semibold whitespace-nowrap">{status}</span>
      </button>
      {open && (
        <div className="mt-2 grid grid-cols-[1fr_1fr_1.3fr_1.3fr] overflow-hidden rounded border border-line2 bg-white">
          <Act onClick={onLess} disabled={left < 1}>
            <Icon name="minus" size={16} />
            {1}
          </Act>
          <Act onClick={onMore}>
            <Icon name="plus" size={16} />
            {1}
          </Act>
          <Act onClick={onChange}>
            <Icon name="edit" size={16} />
            ပြင်မယ်
          </Act>
          <Act onClick={onCancel} red>
            <Icon name="trash" size={16} />
            ဖျက်မယ်
          </Act>
        </div>
      )}
    </div>
  );
}

function Act({ children, red, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { red?: boolean }) {
  return (
    <button
      {...rest}
      className={`flex items-center justify-center gap-1 border-l border-line2 py-1.5 text-[14px] font-semibold first:border-l-0 disabled:opacity-40 ${
        red ? "text-cancel" : ""
      }`}
    >
      {children}
    </button>
  );
}

function CancelSheet({ line, onClose, onAsk }: { line: Line; onClose: () => void; onAsk: (qty: number) => Promise<void> }) {
  const left = line.qty - line.pendingCancel;
  const [qty, setQty] = useState(left);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet title="ဖျက်မယ်" onClose={onClose} width={480}>
      <p className="text-lg font-semibold">{line.name}</p>
      <Chips options={line.options} note={line.note} />
      <p className="mt-3 text-[14px] text-mut">ကောင်တာက လက်ခံမှ ဖျက်မယ်။ လုပ်ပြီးသားဆိုရင် ဘီလ်ထဲ ကျန်မယ်။</p>
      <div className="mt-4 flex items-center gap-3">
        {left > 1 && (
          <div className="flex items-center rounded border border-line2">
            <button onClick={() => setQty(Math.max(1, qty - 1))} className="flex h-12 w-12 items-center justify-center" aria-label="လျှော့">
              <Icon name="minus" />
            </button>
            <span className="num w-12 border-x border-line2 text-center text-xl leading-[48px] font-bold">{qty}</span>
            <button onClick={() => setQty(Math.min(left, qty + 1))} className="flex h-12 w-12 items-center justify-center" aria-label="တိုး">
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
          className="flex h-12 flex-1 items-center justify-center gap-2 rounded bg-cancel text-lg font-bold text-white disabled:opacity-60"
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
  onDone: (path: string | null) => void;
}) {
  const { data } = useLive<{ tables: BoardTable[] }>("/api/view?v=board");
  const [err, setErr] = useState<string | null>(null);
  const list =
    data?.tables.filter((t) => t.id !== tab.tableId && (mode === "move" ? !t.tabId && t.kind === "table" : !!t.tabId)) ?? [];

  async function pick(t: BoardTable) {
    try {
      if (mode === "move") {
        await act({ type: "move", tabId: tab.tabId, toTableId: t.id });
        onDone(null);
      } else {
        await act({ type: "merge", tabId: tab.tabId, intoTabId: t.tabId });
        onDone(`/tab/${t.tabId}`);
      }
    } catch {
      setErr("မရဘူး။ ပြန်စမ်းပါ");
    }
  }

  return (
    <Sheet title={mode === "move" ? `${tableName(tab.label, tab.kind)} ကို ဘယ်စားပွဲ ပြောင်းမလဲ` : `${tableName(tab.label, tab.kind)} ကို ဘယ်စားပွဲနဲ့ ပေါင်းမလဲ`} onClose={onClose} width={640}>
      {err && <p className="mb-3 rounded bg-alert px-3 py-2 text-[14px] font-semibold text-white">{err}</p>}
      {list.length === 0 && <p className="py-6 text-center text-mut">{mode === "move" ? "လွတ်တဲ့ စားပွဲ မရှိဘူး" : "ပေါင်းစရာ စားပွဲ မရှိဘူး"}</p>}
      <div className="grid grid-cols-5 gap-2">
        {list.map((t) => (
          <button key={t.id} onClick={() => pick(t)} className="rounded border border-line2 py-3 text-xl font-bold active:bg-brand-light">
            {t.kind === "takeaway" ? <span className="text-base">ပါဆယ် {t.label}</span> : t.label}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

function NoteSheet({ tab, onClose }: { tab: TabView; onClose: () => void }) {
  const [note, setNote] = useState(tab.note ?? "");
  return (
    <Sheet title="စားပွဲ မှတ်ချက်" onClose={onClose} width={520}>
      <p className="mb-2 text-[14px] text-mut">ဒီမှတ်ချက် ကောင်တာ နှစ်ခုလုံးမှာ ပေါ်မယ်</p>
      <div className="mb-3 flex flex-wrap gap-2">
        {["အတူတူ ချပေး", "ကလေးပါတယ်", "အမြန်လိုတယ်"].map((t) => (
          <button key={t} onClick={() => setNote(t)} className="rounded border border-line2 px-3 py-1.5 font-semibold">
            {t}
          </button>
        ))}
      </div>
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        className="w-full rounded border border-line2 px-3 py-2 leading-[1.9] outline-none focus:border-note"
      />
      <div className="mt-4 flex gap-2">
        {tab.note && (
          <button
            onClick={async () => {
              await act({ type: "note", tabId: tab.tabId, note: null });
              onClose();
            }}
            className="flex h-12 items-center gap-2 rounded border border-line2 px-4 font-semibold text-cancel"
          >
            <Icon name="trash" size={18} />
            ဖယ်မယ်
          </button>
        )}
        <button
          onClick={async () => {
            await act({ type: "note", tabId: tab.tabId, note });
            onClose();
          }}
          className="flex h-12 flex-1 items-center justify-center gap-2 rounded bg-brand text-lg font-bold text-white"
        >
          <Icon name="check" size={20} />
          သိမ်းမယ်
        </button>
      </div>
    </Sheet>
  );
}
