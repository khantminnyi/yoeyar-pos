"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "./icons";
import { useMe } from "./me";
import { act, toLogin, useNow } from "@/lib/live";
import { useEscape } from "./sheet";
import { isMine, LATE, minutes, tableName, waited } from "@/lib/my";
import type { Decision, ReadyLine } from "@/lib/views";
import { useFeedback } from "./toast";
import { Chips } from "./chips";

// what this tablet already told the waiter about. lives outside react so it
// survives moving between screens, and starts empty after a reload
const told: { ready: Set<string> | null; decided: Set<number> | null } = { ready: null, decided: null };

function useAlerts(ready: ReadyLine[] | undefined, decided: Decision[] | undefined) {
  const me = useMe();
  const { toast } = useFeedback();

  useEffect(() => {
    if (!ready) return;
    // the first list after a reload is old news, only things that turn up later get a sound
    if (!told.ready) {
      told.ready = new Set(ready.map((r) => r.id));
      return;
    }
    // samosas you just sent yourself aren't news, the list shows them
    const fresh = ready.filter((r) => !told.ready!.has(r.id) && isMine(r, me.id) && !(r.station === "self" && r.sentBy === me.id));
    for (const r of ready) told.ready.add(r.id);
    if (fresh.length === 1) toast(`${tableName(fresh[0].tableLabel, fresh[0].tableKind)} · ${fresh[0].name} ရပြီ`, { icon: "cloche", sound: "ready" });
    else if (fresh.length > 1) toast(`ကိုယ့်စားပွဲက ${fresh.length} ခု ရပြီ`, { icon: "cloche", sound: "ready" });
  }, [ready, me.id, toast]);

  useEffect(() => {
    if (!decided) return;
    if (!told.decided) {
      told.decided = new Set(decided.map((x) => x.id));
      return;
    }
    for (const x of decided) {
      if (told.decided.has(x.id)) continue;
      told.decided.add(x.id);
      const where = tableName(x.tableLabel, x.tableKind);
      if (x.change) {
        if (x.accepted) toast(`${where} · ${x.name} ပြောင်းပြီးပြီ`, { icon: "edit", kind: "info", sound: "ok" });
        else toast(`${where} · ${x.name} လုပ်ပြီးသားမို့ မပြောင်းဘူး`, { kind: "alert" });
      } else if (x.accepted) toast(`${where} · ${x.name} ${x.qty} ခု ဖျက်ပြီးပြီ`, { icon: "xCircle", kind: "info", sound: "ok" });
      else toast(`${where} · ${x.name} လုပ်ပြီးသားမို့ မဖျက်ဘူး`, { kind: "alert" });
    }
  }, [decided, toast]);
}

type Group = { key: string; label: string; kind: "table" | "takeaway"; mine: boolean; lines: ReadyLine[]; oldest: number };

// one trip per table: every ready line of a table together, own tables first, longest waiting first
function groupByTable(list: ReadyLine[], myId: number, now: number): Group[] {
  const map = new Map<string, Group>();
  for (const r of list) {
    // by bill, not by name. a part of a table or an old takeaway can share a label
    const key = String(r.tabId);
    const at = r.readyAt ?? now;
    const g = map.get(key);
    if (g) {
      g.lines.push(r);
      g.oldest = Math.min(g.oldest, at);
    } else {
      map.set(key, { key, label: r.tableLabel, kind: r.tableKind, mine: isMine(r, myId), lines: [r], oldest: at });
    }
  }
  return [...map.values()].sort((x, y) => Number(y.mine) - Number(x.mine) || x.oldest - y.oldest);
}

export function ReadyColumn({
  ready,
  decided,
  active,
}: {
  ready: ReadyLine[] | undefined;
  decided: Decision[] | undefined;
  active: "tables" | "tab";
}) {
  const me = useMe();
  const now = useNow(15_000);
  const { toast } = useFeedback();
  const [drawer, setDrawer] = useState(false);
  const [busy, setBusy] = useState<string[]>([]);
  const [missed, setMissed] = useState<string[]>([]);
  useAlerts(ready, decided);
  const list = ready ?? [];
  const groups = groupByTable(list, me.id, now);
  const mineCount = list.filter((r) => isMine(r, me.id)).length;
  // the cashier and owner have no tables of their own, one plain list does for them
  const split = me.role === "waiter";
  const firstOther = groups.findIndex((g) => !g.mine);

  async function undo(ids: string[]) {
    const res = await Promise.allSettled(ids.map((lineId) => act({ type: "unserve", lineId })));
    const bad = res.filter((x) => x.status === "rejected").length;
    if (bad) toast(`${bad} ခု ပြန်မထည့်ရသေးဘူး`, { kind: "alert" });
    else toast("ပြန်ထည့်ပြီးပြီ", { kind: "info", icon: "undo" });
  }

  async function serve(lines: ReadyLine[], where: string) {
    const ids = lines.filter((l) => l.pendingCancel === 0 && !busy.includes(l.id)).map((l) => l.id);
    if (ids.length === 0) return;
    setBusy((b) => [...b, ...ids]);
    setMissed((m) => m.filter((id) => !ids.includes(id)));
    try {
      const r = await act<{ done: string[] }>({ type: "servedMany", lineIds: ids });
      if (r.done.length) toast(`${where} ပေးပြီးပြီ`, { icon: "checkCircle", action: { label: "ပြန်ထည့်", run: () => void undo(r.done) } });
      // the server skips lines that aren't ready any more, usually someone else served them first.
      // the refetch takes them off the list, nothing to retry
      if (r.done.length < ids.length) toast("တခြားသူ ပေးပြီးသားပါ", { kind: "info", sound: null });
    } catch {
      // can't tell what the server got, the next refresh shows what is still waiting
      setMissed((m) => [...m, ...ids]);
      toast("မပေးရသေးဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" });
    } finally {
      setBusy((b) => b.filter((id) => !ids.includes(id)));
    }
  }

  const cards = (
    <>
      {list.length === 0 && (
        <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-mut">
          <Icon name="cloche" size={36} className="text-faint" />
          ယူစရာ မရှိသေးဘူး
        </div>
      )}
      {groups.map((g, i) => (
        <div key={g.key}>
          {split && i === 0 && g.mine && (
            <p className="flex items-center justify-between bg-table px-4 py-1.5 text-lg leading-[1.8] font-bold">
              ကိုယ့်စားပွဲ <span className="num">{mineCount}</span>
            </p>
          )}
          {split && i === firstOther && (
            <p className={`flex items-center justify-between bg-line px-4 text-[15px] leading-[1.8] font-semibold text-mut ${i > 0 ? "mt-5" : ""}`}>
              တခြားသူ့စားပွဲ <span className="num">{list.length - mineCount}</span>
            </p>
          )}
          <ReadyGroup g={g} now={now} mine={g.mine || !split} busy={busy} missed={missed} onServe={serve} />
        </div>
      ))}
    </>
  );

  return (
    <>
      <aside className="hidden min-h-0 flex-col overflow-hidden border-r border-line bg-white lg:flex">
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2">
          <b className="text-xl font-bold text-brand-dark">ရိုးရာ</b>
          <span className="flex min-w-0 items-center gap-1.5 font-semibold">
            <Icon name="user" size={18} className="text-mut" />
            <span className="truncate">{me.name}</span>
          </span>
        </div>
        <ReadyHead count={list.length} />
        <div className="min-h-0 flex-1 overflow-y-auto bg-canvas pb-3">{cards}</div>
        <nav className="grid grid-cols-2 border-t border-line">
          <Link
            href="/tables"
            className={`flex min-h-14 items-center justify-center gap-2 font-semibold whitespace-nowrap ${
              active === "tables" ? "text-ink shadow-[inset_0_-4px_0_var(--color-brand)]" : "text-mut"
            }`}
          >
            <Icon name="grid" size={20} />
            စားပွဲတွေ
          </Link>
          <LogoutButton className="flex min-h-14 items-center justify-center gap-2 border-l border-line font-semibold whitespace-nowrap text-mut" />
        </nav>
      </aside>

      {/* narrow screens: the ready list folds into a button so the order still fits */}
      <button
        onClick={() => setDrawer(true)}
        aria-label="ရပြီ"
        className={`fixed bottom-4 left-4 z-30 flex min-h-14 items-center gap-2 rounded px-5 text-lg font-bold whitespace-nowrap shadow-[var(--shadow-pop)] transition-transform active:scale-[0.98] lg:hidden ${
          mineCount ? "bg-ready text-white" : "bg-white text-ready"
        }`}
      >
        <Icon name="cloche" size={22} />
        ရပြီ
        {list.length > 0 && (
          <span className="num digits absolute -top-2 -right-2 flex h-7 min-w-7 items-center justify-center rounded-full bg-ink px-1.5 text-[15px] leading-none font-bold text-white">
            {list.length > 99 ? "99+" : list.length}
          </span>
        )}
      </button>
      {drawer && <Drawer onClose={() => setDrawer(false)}>
        <ReadyHead count={list.length} onClose={() => setDrawer(false)} />
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-canvas pb-3">{cards}</div>
        <LogoutButton className="flex min-h-14 shrink-0 items-center justify-center gap-2 border-t border-line font-semibold text-mut" />
      </Drawer>}
    </>
  );
}

function Drawer({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  useEscape(onClose);
  return (
    <div className="anim-fade fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={onClose}>
      <div className="anim-in absolute inset-y-0 left-0 flex w-[360px] max-w-[92vw] flex-col bg-white" onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

function ReadyHead({ count, onClose }: { count: number; onClose?: () => void }) {
  return (
    <div className="flex items-center justify-between gap-2 bg-ready px-4 py-2 text-white">
      <b className="flex items-center gap-2 text-lg font-bold whitespace-nowrap">
        <Icon name="cloche" size={22} />
        ရပြီ၊ ယူသွားပါ
      </b>
      <span className="flex items-center gap-2">
        <span className="num digits flex min-h-8 min-w-8 items-center justify-center rounded bg-white px-2 text-lg leading-none font-bold text-ready">{count}</span>
        {onClose && (
          <button onClick={onClose} className="flex h-12 w-12 items-center justify-center rounded bg-white/20" aria-label="ပိတ်မယ်">
            <Icon name="x" size={22} />
          </button>
        )}
      </span>
    </div>
  );
}

export function LogoutButton({ className }: { className: string }) {
  const { confirm, toast } = useFeedback();
  return (
    <button
      onClick={async () => {
        if (!(await confirm({ title: "ထွက်မှာ သေချာလား", ok: "ထွက်မယ်", icon: "logout" }))) return;
        try {
          await fetch("/api/logout", { method: "POST" });
        } catch {
          // the server never heard it, so this person is still logged in
          toast("လိုင်းပြတ်နေတယ်။ ပြန်နှိပ်ပါ", { kind: "alert" });
          return;
        }
        toLogin();
      }}
      className={className}
    >
      <Icon name="logout" size={20} />
      ထွက်မယ်
    </button>
  );
}

export function TableBadge({ label, kind, solid = true, size = "md" }: { label: string; kind: "table" | "takeaway"; solid?: boolean; size?: "md" | "lg" }) {
  const box = size === "lg" ? "min-h-14 min-w-14 text-3xl" : "min-h-12 min-w-12 text-xl";
  if (kind === "takeaway") {
    return (
      <span className={`flex flex-col items-center justify-center rounded bg-ink px-1.5 leading-[1.8] font-bold text-white ${box}`}>
        <Icon name="bag" size={size === "lg" ? 18 : 15} />
        <span className="text-base">{label}</span>
      </span>
    );
  }
  return (
    <span className={`num digits flex items-center justify-center rounded px-1.5 leading-none font-bold ${box} ${solid ? "bg-table" : "border-2 border-table bg-white"}`}>
      {label}
    </span>
  );
}

function ReadyGroup({
  g,
  now,
  mine,
  busy,
  missed,
  onServe,
}: {
  g: Group;
  now: number;
  mine: boolean;
  busy: string[];
  missed: string[];
  onServe: (lines: ReadyLine[], where: string) => void;
}) {
  const mins = minutes(g.oldest, now);
  const late = mins >= LATE.ready;
  const where = tableName(g.label, g.kind);
  const servable = g.lines.filter((l) => l.pendingCancel === 0);
  const working = g.lines.some((l) => busy.includes(l.id));
  const one = g.lines.length === 1;
  // two people can add to one table. then each dish says whose it was
  const names = [...new Set(g.lines.map((l) => l.waiterName).filter((n) => n !== null))];

  return (
    <div
      className={`anim-in mx-2.5 mt-2 overflow-clip rounded ${mine ? "border-l-[6px] border-table bg-white shadow-[var(--shadow-card)]" : "border border-line bg-canvas"} ${
        late && mine ? "ring-2 ring-late" : ""
      }`}
    >
      <div className="flex items-start gap-3 p-2.5">
        <TableBadge label={g.label} kind={g.kind} solid={mine} />
        <div className="min-w-0 flex-1">
          {one ? <LineText r={g.lines[0]} failed={missed.includes(g.lines[0].id)} /> : null}
          {!one && <div className="text-[17px] leading-[1.8] font-semibold">{g.lines.length} ခု ရပြီ</div>}
          <div className="flex flex-wrap items-center gap-x-1.5 text-[15px] leading-[1.8] text-mut">
            {names.length === 1 && <OrderedBy name={names[0]} />}
            <span className={`flex items-center gap-1 whitespace-nowrap ${late ? "font-bold text-late" : ""}`}>
              <Icon name="clock" size={15} />
              {waited(now - mins * 60_000, now)}
            </span>
          </div>
        </div>
        {one && <ServeButton disabled={working || servable.length === 0} onClick={() => onServe(g.lines, where)} mine={mine} />}
      </div>
      {!one && (
        // the div keeps the sticky button below the table number, never on top of it
        <div>
          <div className="border-t border-line">
            {g.lines.map((r) => (
              <div key={r.id} className="flex items-start gap-2 border-b border-line py-1.5 pr-2.5 pl-3.5 last:border-b-0">
                <div className="min-w-0 flex-1">
                  <LineText r={r} failed={missed.includes(r.id)} />
                  {names.length > 1 && r.waiterName && <OrderedBy name={r.waiterName} />}
                </div>
                <button
                  disabled={busy.includes(r.id) || r.pendingCancel > 0}
                  onClick={() => onServe([r], where)}
                  aria-label="ပေးပြီးပြီ"
                  className="flex min-h-12 w-14 shrink-0 items-center justify-center rounded border border-ready text-ready transition-transform active:scale-[0.98] disabled:opacity-40"
                >
                  <Icon name="check" size={24} />
                </button>
              </div>
            ))}
          </div>
          {/* sticks to the bottom of the list while its table is on screen, a big table runs past the fold */}
          <button
            disabled={working || servable.length === 0}
            onClick={() => onServe(g.lines, where)}
            className={`sticky -bottom-3 flex min-h-12 w-full items-center justify-center gap-2 text-[17px] font-bold whitespace-nowrap transition-transform active:scale-[0.99] disabled:opacity-40 ${
              mine ? "bg-ready text-white" : "bg-ready-light text-ready"
            }`}
          >
            <Icon name="checks" size={24} />
            ပေးပြီးပြီ <span className="num">×{servable.length}</span>
          </button>
        </div>
      )}
    </div>
  );
}

function OrderedBy({ name }: { name: string }) {
  return (
    <span className="flex min-w-0 items-center gap-1 text-[15px] leading-[1.8] font-semibold text-ink">
      <Icon name="user" size={15} className="shrink-0" />
      <span className="min-w-0">{name}</span>
    </span>
  );
}

function ServeButton({ disabled, onClick, mine }: { disabled: boolean; onClick: () => void; mine: boolean }) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className={`-my-2.5 -mr-2.5 flex w-[76px] shrink-0 flex-col items-center justify-center gap-0.5 self-stretch px-1 text-[15px] font-bold whitespace-nowrap transition-transform active:scale-[0.98] disabled:opacity-40 ${
        mine ? "bg-ready text-white" : "border-l border-line bg-ready-light text-ready"
      }`}
    >
      <Icon name="check" size={26} />
      ပေးပြီးပြီ
    </button>
  );
}

function LineText({ r, failed }: { r: ReadyLine; failed: boolean }) {
  return (
    <>
      <div className="text-[17px] leading-[1.8] font-semibold">
        {r.name} <span className="num text-mut">×{r.qty}</span>
      </div>
      {r.station === "self" && (
        <span className="mr-1 inline-block rounded-sm border border-ink px-1.5 text-[14px] leading-[1.8] font-semibold whitespace-nowrap">ကိုယ်တိုင်ယူ</span>
      )}
      <Chips options={r.options} note={r.note} parcel={r.parcel} />
      {r.pendingCancel > 0 && (
        <div className={`mt-1 flex items-center gap-1 text-[15px] font-semibold ${r.changing ? "" : "text-cancel"}`}>
          <Icon name="hourglass" size={16} />
          {r.changing ? "ပြောင်းဖို့ ပြောထားတယ်၊ မပေးနဲ့ဦး" : "ဖျက်ဖို့ ပြောထားတယ်၊ မပေးနဲ့ဦး"}
        </div>
      )}
      {failed && <div className="text-[15px] font-semibold underline">မပေးရသေးဘူး။ ပြန်နှိပ်ပါ</div>}
    </>
  );
}
