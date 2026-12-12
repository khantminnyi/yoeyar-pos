"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "./icons";
import { useMe } from "./me";
import { act, toLogin, useNow } from "@/lib/live";
import { LATE, minutes } from "@/lib/my";
import type { ReadyLine } from "@/lib/views";
import { Chips } from "./chips";

export function ReadyColumn({ ready, active }: { ready: ReadyLine[]; active: "tables" | "tab" }) {
  const me = useMe();
  const now = useNow(15_000);
  const mine = ready.filter((r) => r.waiterId === me.id);
  const others = ready.filter((r) => r.waiterId !== me.id);

  return (
    <aside className="flex min-h-0 flex-col overflow-hidden border-r border-line bg-white">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <b className="text-lg font-bold text-brand-dark">ရိုးရာ</b>
        <span className="flex items-center gap-1.5 text-[14px] font-semibold">
          <Icon name="user" size={16} className="text-mut" />
          {me.name}
        </span>
      </div>

      <div className="flex items-baseline justify-between px-4 pt-3 pb-1">
        <b className="flex items-center gap-2 text-[17px] font-bold">
          <Icon name="tray" size={18} />
          ရပြီ၊ ယူသွားပါ
        </b>
        <span className="font-bold text-ready">{ready.length}</span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pb-3">
        {ready.length === 0 && <p className="px-4 py-6 text-center text-[14px] text-mut">ယူစရာ မရှိသေးဘူး</p>}
        {mine.length > 0 && <p className="px-4 pt-2 text-[13px] text-mut">ကိုယ့်စားပွဲ</p>}
        {mine.map((r) => (
          <ReadyCard key={r.id} r={r} now={now} mine />
        ))}
        {others.length > 0 && <p className="px-4 pt-3 text-[13px] text-mut">တခြားသူ့စားပွဲ</p>}
        {others.map((r) => (
          <ReadyCard key={r.id} r={r} now={now} mine={false} />
        ))}
      </div>

      <nav className="grid grid-cols-2 border-t border-line">
        <Link
          href="/tables"
          className={`flex items-center justify-center gap-2 py-2.5 font-semibold ${
            active === "tables" ? "text-ink shadow-[inset_0_-3px_0_var(--color-brand)]" : "text-mut"
          }`}
        >
          <Icon name="grid" size={16} />
          စားပွဲတွေ
        </Link>
        <button
          onClick={async () => {
            await fetch("/api/logout", { method: "POST" });
            toLogin();
          }}
          className="flex items-center justify-center gap-2 py-2.5 font-semibold text-mut"
        >
          <Icon name="logout" size={16} />
          ထွက်မယ်
        </button>
      </nav>
    </aside>
  );
}

function ReadyCard({ r, now, mine }: { r: ReadyLine; now: number; mine: boolean }) {
  const [busy, setBusy] = useState(false);
  const mins = minutes(r.readyAt ?? now, now);
  const late = mins >= LATE.ready;
  const takeaway = r.tableKind === "takeaway";
  const waitCancel = r.pendingCancel > 0;
  const [failed, setFailed] = useState(false);

  return (
    <div
      className={`mx-3 mt-1.5 grid grid-cols-[48px_1fr_44px] items-center gap-2.5 rounded border py-2 pr-2 pl-2.5 ${
        late ? "border-[#f0cfb2] bg-late-light" : mine ? "border-line bg-white" : "border-line bg-[#fafbfb]"
      }`}
    >
      <span
        className={`flex min-h-10 items-center justify-center rounded py-0.5 text-center leading-[1.8] font-bold ${
          takeaway ? "bg-ink text-[13px] text-white" : mine ? "bg-table text-base" : "border-[1.5px] border-table bg-white text-base"
        }`}
      >
        {takeaway ? (
          <span>
            ပါဆယ်
            <br />
            {r.tableLabel}
          </span>
        ) : (
          r.tableLabel
        )}
      </span>
      <div className="min-w-0">
        <div className="leading-[1.6] font-semibold">
          {r.name} <span className="num">×{r.qty}</span>
        </div>
        <Chips options={r.options} note={r.note} />
        {waitCancel && (
          <div className="flex items-center gap-1 text-[13px] font-semibold text-cancel">
            <Icon name="bell" size={13} />
            ဖျက်ဖို့ ပြောထားတယ်၊ မပေးနဲ့ဦး
          </div>
        )}
        {failed && <div className="text-[13px] font-semibold text-ink underline">မရဘူး၊ ပြန်နှိပ်ပါ</div>}
        <div className="flex items-center gap-1 text-[13px] leading-[1.6] text-mut">
          {!mine && r.waiterName && <span className="text-ink">{r.waiterName} ·</span>}
          <span className={`flex items-center gap-1 ${late ? "font-semibold text-late" : ""}`}>
            <Icon name="clock" size={13} />
            {mins} မိနစ်
          </span>
        </div>
      </div>
      <button
        disabled={busy || waitCancel}
        aria-label="ပေးပြီး"
        onClick={async () => {
          setBusy(true);
          setFailed(false);
          try {
            await act({ type: "served", lineId: r.id });
          } catch {
            setFailed(true);
          } finally {
            setBusy(false);
          }
        }}
        className={`flex h-11 w-11 items-center justify-center rounded disabled:opacity-50 ${
          mine ? "bg-ready text-white" : "border-[1.5px] border-ready bg-white text-ready"
        }`}
      >
        <Icon name="check" size={22} />
      </button>
    </div>
  );
}
