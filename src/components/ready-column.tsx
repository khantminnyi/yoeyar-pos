"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "./icons";
import { useMe } from "./me";
import { act, toLogin, useNow } from "@/lib/live";
import { LATE, minutes, tableName } from "@/lib/my";
import type { Decision, ReadyLine } from "@/lib/views";
import { useFeedback } from "./toast";
import { Chips } from "./chips";
import { chime } from "@/lib/chime";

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
    const fresh = ready.filter((r) => !told.ready!.has(r.id) && r.waiterId === me.id);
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
      if (x.accepted) toast(`${where} · ${x.name} ${x.qty} ခု ဖျက်ပြီးပြီ`, { icon: "xCircle", kind: "info", sound: "ok" });
      else toast(`${where} · ${x.name} လုပ်ပြီးသားမို့ မဖျက်ဘူး`, { kind: "alert" });
    }
  }, [decided, toast]);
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
  const [drawer, setDrawer] = useState(false);
  useAlerts(ready, decided);
  const list = ready ?? [];
  const mine = list.filter((r) => r.waiterId === me.id);
  const others = list.filter((r) => r.waiterId !== me.id);

  const cards = (
    <>
      {list.length === 0 && (
        <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-mut">
          <Icon name="cloche" size={36} className="text-faint" />
          ယူစရာ မရှိသေးဘူး
        </div>
      )}
      {mine.length > 0 && <p className="px-4 pt-3 pb-1 text-[15px] font-semibold text-mut">ကိုယ့်စားပွဲ</p>}
      {mine.map((r) => (
        <ReadyCard key={r.id} r={r} now={now} mine />
      ))}
      {others.length > 0 && <p className="px-4 pt-4 pb-1 text-[15px] font-semibold text-mut">တခြားသူ့စားပွဲ</p>}
      {others.map((r) => (
        <ReadyCard key={r.id} r={r} now={now} mine={false} />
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
            className={`flex h-14 items-center justify-center gap-2 font-semibold whitespace-nowrap ${
              active === "tables" ? "text-ink shadow-[inset_0_-4px_0_var(--color-brand)]" : "text-mut"
            }`}
          >
            <Icon name="grid" size={20} />
            စားပွဲတွေ
          </Link>
          <LogoutButton className="flex h-14 items-center justify-center gap-2 border-l border-line font-semibold whitespace-nowrap text-mut" />
        </nav>
      </aside>

      {/* narrow screens: the ready list folds into a button so the order still fits */}
      <button
        onClick={() => setDrawer(true)}
        className={`fixed bottom-4 left-4 z-30 flex h-14 items-center gap-2 rounded px-5 text-lg font-bold whitespace-nowrap shadow-[var(--shadow-pop)] lg:hidden ${
          mine.length ? "bg-ready text-white" : "bg-white text-ready"
        }`}
      >
        <Icon name="cloche" size={22} />
        ရပြီ <span className="num">{list.length}</span>
      </button>
      {drawer && (
        <div className="anim-fade fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={() => setDrawer(false)}>
          <div className="anim-in absolute inset-y-0 left-0 flex w-[340px] max-w-[90vw] flex-col bg-white" onClick={(e) => e.stopPropagation()}>
            <ReadyHead count={list.length} onClose={() => setDrawer(false)} />
            <div className="min-h-0 flex-1 overflow-y-auto bg-canvas pb-3">{cards}</div>
            <LogoutButton className="flex h-14 items-center justify-center gap-2 border-t border-line font-semibold text-mut" />
          </div>
        </div>
      )}
    </>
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
        <span className="num flex h-8 min-w-8 items-center justify-center rounded bg-white px-2 text-lg font-bold text-ready">{count}</span>
        {onClose && (
          <button onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded bg-white/20" aria-label="ပိတ်မယ်">
            <Icon name="x" size={22} />
          </button>
        )}
      </span>
    </div>
  );
}

export function LogoutButton({ className }: { className: string }) {
  const { confirm } = useFeedback();
  return (
    <button
      onClick={async () => {
        if (!(await confirm({ title: "ထွက်မှာ သေချာလား", ok: "ထွက်မယ်", icon: "logout" }))) return;
        await fetch("/api/logout", { method: "POST" });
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
  const box = size === "lg" ? "h-14 min-w-14 text-3xl" : "min-h-12 min-w-12 text-xl";
  if (kind === "takeaway") {
    return (
      <span className={`flex flex-col items-center justify-center rounded bg-ink px-1.5 leading-[1.5] font-bold text-white ${box}`}>
        <Icon name="bag" size={size === "lg" ? 18 : 15} />
        <span className="text-base">{label}</span>
      </span>
    );
  }
  return (
    <span className={`num flex items-center justify-center rounded px-1.5 font-bold ${box} ${solid ? "bg-table" : "border-2 border-table bg-white"}`}>
      {label}
    </span>
  );
}

function ReadyCard({ r, now, mine }: { r: ReadyLine; now: number; mine: boolean }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const mins = minutes(r.readyAt ?? now, now);
  const late = mins >= LATE.ready;
  const waitCancel = r.pendingCancel > 0;

  return (
    <div
      className={`anim-in mx-2.5 mt-2 flex overflow-hidden rounded bg-white shadow-[var(--shadow-card)] ${
        late ? "ring-2 ring-late" : mine ? "" : "opacity-90"
      }`}
    >
      <div className="grid min-w-0 flex-1 grid-cols-[auto_1fr] items-start gap-x-3 p-2.5">
        <TableBadge label={r.tableLabel} kind={r.tableKind} solid={mine} />
        <div className="min-w-0">
          <div className="text-[17px] leading-[1.7] font-semibold">
            {r.name} <span className="num text-mut">×{r.qty}</span>
          </div>
          <Chips options={r.options} note={r.note} parcel={r.parcel} />
          {waitCancel && (
            <div className="mt-1 flex items-center gap-1 text-[15px] font-semibold text-cancel">
              <Icon name="hourglass" size={16} />
              ဖျက်ဖို့ ပြောထားတယ်၊ မပေးနဲ့ဦး
            </div>
          )}
          {failed && <div className="text-[15px] font-semibold underline">မရဘူး၊ ပြန်နှိပ်ပါ</div>}
          <div className="flex items-center gap-1.5 text-[15px] leading-[1.7] text-mut">
            {!mine && r.waiterName && <span className="text-ink">{r.waiterName} ·</span>}
            <span className={`flex items-center gap-1 ${late ? "font-bold text-late" : ""}`}>
              <Icon name="clock" size={15} />
              {mins} မိနစ်
            </span>
          </div>
        </div>
      </div>
      <button
        disabled={busy || waitCancel}
        onClick={async () => {
          setBusy(true);
          setFailed(false);
          try {
            await act({ type: "served", lineId: r.id });
            chime("ok");
          } catch {
            setFailed(true);
          } finally {
            setBusy(false);
          }
        }}
        className={`flex w-[76px] shrink-0 flex-col items-center justify-center gap-0.5 px-1 text-[15px] font-bold whitespace-nowrap disabled:opacity-40 ${
          mine ? "bg-ready text-white" : "border-l border-line bg-ready-light text-ready"
        }`}
      >
        <Icon name="check" size={26} />
        ပေးပြီးပြီ
      </button>
    </div>
  );
}
