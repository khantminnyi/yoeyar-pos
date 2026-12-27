"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import { useMe } from "@/components/me";
import { Offline } from "@/components/offline";
import { LogoutButton, ReadyColumn } from "@/components/ready-column";
import { Sheet } from "@/components/sheet";
import { useFeedback } from "@/components/toast";
import { act, isOffline, useClient, useLive, useNow } from "@/lib/live";
import { dayStart, isMine, kyat, minutes, sat, wait, waited } from "@/lib/my";
import type { BoardTable, Decision, PayMethod, ReadyLine, TabView } from "@/lib/views";
import { PaySheet, usePay } from "../tab/[id]/pay";

type View = "all" | "mine";

type Board = { tables: BoardTable[]; ready: ReadyLine[]; decided: Decision[] };

export default function Tables() {
  const { data, online } = useLive<Board>("/api/view?v=board");
  const router = useRouter();
  const me = useMe();
  const { toast } = useFeedback();
  const now = useNow(10_000);
  const client = useClient();
  const [opening, setOpening] = useState<number | "ta" | null>(null);
  const [menu, setMenu] = useState(false);
  const [picked, setPicked] = useState<View | null>(null);
  const [paying, setPaying] = useState<number | null>(null);
  const isWaiter = me.role === "waiter";
  // someone with tables of their own starts on those every shift. a look at the rest only lasts until the tab closes
  const assigned = data?.tables.some((t) => t.staffIds.includes(me.id)) ?? false;
  const viewKey = `tables-view-${me.id}`;
  const view: View = picked ?? (client ? (sessionStorage.getItem(viewKey) as View | null) : null) ?? (assigned ? "mine" : "all");

  function pickView(v: View) {
    sessionStorage.setItem(viewKey, v);
    setPicked(v);
  }

  // a split table comes back as one row per part, the tile shows them together
  const groups: BoardTable[][] = [];
  for (const t of data?.tables ?? []) {
    const last = groups.at(-1);
    if (last && last[0].id === t.id) last.push(t);
    else groups.push([t]);
  }

  async function go(t: BoardTable) {
    if (opening !== null) return;
    if (isOffline()) return toast("လိုင်းပြတ်နေလို့ ဖွင့်မရသေးဘူး", { kind: "alert" });
    if (t.tabId) return router.push(`/tab/${t.tabId}`);
    setOpening(t.id);
    try {
      const r = await act<{ tabId: number }>({ type: "open", tableId: t.id });
      router.push(`/tab/${r.tabId}`);
    } catch {
      toast("မဖွင့်ရသေးဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" });
      setOpening(null);
    }
  }

  async function takeaway() {
    if (opening !== null) return;
    setOpening("ta");
    try {
      const r = await act<{ tabId: number }>({ type: "takeaway" });
      router.push(`/tab/${r.tabId}`);
    } catch {
      toast("မဖွင့်ရသေးဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" });
      setOpening(null);
    }
  }

  // without tables of their own, mine is whatever they opened, plus free ones and any with food ready
  const inMine = (t: BoardTable) => isMine(t, me.id) || (!assigned && ((!t.tabId && !t.joinedTo) || t.ready > 0));
  const shown = isWaiter && view === "mine" ? groups.filter((g) => g.some(inMine)) : groups;
  const hidden = groups.length - shown.length;

  const links: { href: string; label: string; icon: IconName }[] = [];
  if (me.canClose) links.push({ href: "/paid", label: "ရှင်းပြီးသား", icon: "receipt" });
  if (me.role === "owner" || me.role === "cashier") {
    links.push({ href: "/kitchen?s=food", label: "မီးဖိုချောင်", icon: "pot" });
    links.push({ href: "/kitchen?s=drink", label: "လက်ဖက်ရည် ကောင်တာ", icon: "pot" });
    links.push({ href: "/days", label: "ငွေစာရင်း", icon: "cash" });
  }
  if (me.role === "owner") links.push({ href: "/stock", label: "ပစ္စည်းစာရင်း", icon: "bag" });
  if (me.role === "owner") links.push({ href: "/history", label: "အော်ဒါ မှတ်တမ်း", icon: "list" });
  if (me.role === "owner") links.push({ href: "/admin", label: "မီနူး၊ ဝန်ထမ်း", icon: "menu" });
  links.push({ href: "/guide", label: "သုံးနည်း", icon: "help" });
  // a waiter has one or two, those fit on the row
  const fold = links.length > 2;

  const head = "flex min-h-12 shrink-0 items-center gap-1.5 rounded border border-line2 bg-white px-3.5 font-semibold whitespace-nowrap";

  return (
    <main className="grid h-full grid-cols-1 lg:grid-cols-[minmax(280px,25vw)_minmax(0,1fr)]">
      <Offline online={online} />
      <ReadyColumn ready={data?.ready} decided={data?.decided} active="tables" />
      <section className="@container flex min-h-0 min-w-0 flex-col">
        <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-white px-4 py-2">
          <h1 className="text-2xl leading-[1.8] font-bold whitespace-nowrap">စားပွဲတွေ</h1>
          <div className="hidden flex-wrap gap-2 text-[15px] @min-[1100px]:flex">
            <Key cls="bg-wait-light text-wait" icon="pot">လုပ်နေတုန်း</Key>
            <Key cls="bg-ready text-white" icon="cloche">သွားယူပါ</Key>
            <Key cls="bg-late-light text-late" icon="clock">ကြာနေပြီ</Key>
          </div>
          <div className="flex-1" />
          <div className="flex flex-wrap items-center gap-2">
            {links.map((l) => (
              <Link key={l.href} href={l.href} className={`${head} ${fold ? "hidden @min-[1180px]:flex" : ""}`}>
                <Icon name={l.icon} size={20} />
                {l.label}
              </Link>
            ))}
            {fold && (
              <button onClick={() => setMenu(true)} className={`${head} @min-[1180px]:hidden`}>
                <Icon name="menu" size={20} />
                တခြား
              </button>
            )}
            <button
              onClick={takeaway}
              disabled={opening !== null}
              className="flex min-h-12 shrink-0 items-center gap-2 rounded bg-brand px-5 text-lg font-bold whitespace-nowrap text-white transition-transform active:scale-[0.98] disabled:opacity-60"
            >
              <Icon name="bag" size={22} />
              ပါဆယ်အသစ်
            </button>
          </div>
        </header>
        {menu && (
          <Sheet title="တခြား" onClose={() => setMenu(false)} width={420}>
            <div className="flex flex-col gap-2">
              {links.map((l) => (
                <Link key={l.href} href={l.href} className="flex min-h-14 items-center gap-3 rounded border border-line2 px-4 text-lg font-semibold">
                  <Icon name={l.icon} size={22} />
                  {l.label}
                </Link>
              ))}
              <LogoutButton className="flex min-h-14 items-center gap-3 rounded border border-line2 px-4 text-lg font-semibold text-mut" />
            </div>
          </Sheet>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {isWaiter && (
            <div className="flex flex-wrap items-center gap-2 px-4 pt-4">
              <div className="flex rounded border border-line2 bg-white p-0.5">
                {(["mine", "all"] as const).map((v) => (
                  <button
                    key={v}
                    onClick={() => pickView(v)}
                    className={`min-h-12 rounded px-4 font-semibold whitespace-nowrap ${view === v ? "bg-ink text-white" : "text-mut"}`}
                  >
                    {v === "all" ? "အားလုံး" : "ကိုယ့်စားပွဲ"}
                  </button>
                ))}
              </div>
              {hidden > 0 && <span className="text-[15px] text-mut">တခြားသူ့စားပွဲ {hidden} လုံး ဖျောက်ထားတယ်</span>}
            </div>
          )}
          <div className="grid auto-rows-min grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3 p-4 pb-24 lg:pb-4">
            {shown.map((g) =>
              g.length > 1 ? (
                <SplitTile key={`s${g[0].id}`} parts={g} now={now} onOpen={go} onPay={setPaying} />
              ) : (
                <Tile key={g[0].tabId ?? `t${g[0].id}`} t={g[0]} now={now} busy={opening === g[0].id} onOpen={() => go(g[0])} onPay={setPaying} />
              ),
            )}
          </div>
        </div>
      </section>
      {paying !== null && <QuickPay key={paying} tabId={paying} onClose={() => setPaying(null)} />}
    </main>
  );
}

function Key({ cls, icon, children }: { cls: string; icon: IconName; children: React.ReactNode }) {
  return (
    <span className={`flex items-center gap-1 rounded px-2 py-0.5 font-semibold whitespace-nowrap ${cls}`}>
      <Icon name={icon} size={16} />
      {children}
    </span>
  );
}

// straight from the tables to the ways to pay, without opening the order first
function QuickPay({ tabId, onClose }: { tabId: number; onClose: () => void }) {
  const me = useMe();
  const { data, gone } = useLive<{ tab: TabView; methods: PayMethod[]; cashNotes: boolean }>(`/api/view?v=tab&id=${tabId}`);
  const { pay, closing } = usePay(onClose);
  if (!data || gone) return null;
  return (
    <PaySheet
      canAnswer={me.role === "cashier" || me.role === "owner"}
      tab={data.tab}
      methods={data.methods}
      cashNotes={data.cashNotes}
      busy={closing}
      onPay={(m, total) => pay(data.tab, m, total)}
      onClose={onClose}
    />
  );
}

// only once everything is on the table, before that the bill can't close anyway
const canPay = (t: BoardTable, canClose: boolean) => canClose && t.tabId !== null && t.total > 0 && t.waiting + t.ready === 0;

function PayButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex min-h-12 w-full items-center justify-center gap-1.5 rounded border-2 border-ink bg-white font-bold whitespace-nowrap transition-transform active:scale-[0.98]"
    >
      <Icon name="cash" size={20} />
      ငွေရှင်းမယ်
    </button>
  );
}

function stateOf(t: BoardTable, now: number) {
  const w = t.oldestWaitingAt !== null && t.waiting > 0 ? wait(t.oldestWaitingAt, now) : "ok";
  return { late: w === "late", slow: w === "slow", mins: w === "ok" ? 0 : minutes(t.oldestWaitingAt!, now) };
}

const fromYesterday = (t: BoardTable, now: number) => t.openedAt !== null && t.openedAt < dayStart(now);

// every pill is short enough for the narrowest tile (150px less padding), and a long one shrinks instead of spilling out
function Pills({ t, now }: { t: BoardTable; now: number }) {
  const { late, slow, mins } = stateOf(t, now);
  return (
    <span className="flex min-w-0 flex-wrap gap-1.5">
      {(late || slow) && (
        <Pill cls={late ? "bg-late text-white" : "bg-slow-light text-slow"} icon="clock">
          <span className="num">{waited(now - mins * 60_000, now)}</span>
        </Pill>
      )}
      {t.ready > 0 && (
        <Pill cls="bg-ready text-white" icon="cloche">
          <span className="num">{t.ready}</span> သွားယူ
        </Pill>
      )}
      {t.waiting > 0 && !late && !slow && (
        <Pill cls="bg-wait-light text-wait" icon="pot">
          <span className="num">{t.waiting}</span> လုပ်နေ
        </Pill>
      )}
      {t.waiting + t.ready === 0 &&
        (t.served > 0 ? (
          <Pill cls="text-mut" icon="checkCircle">
            ပေးပြီး
          </Pill>
        ) : (
          <Pill cls="text-mut" icon="plus">
            မမှာရသေး
          </Pill>
        ))}
    </span>
  );
}

function YesterdayPill() {
  return (
    <Pill cls="border border-ink text-ink" icon="calendar">
      မနေ့က ဖွင့်တာ
    </Pill>
  );
}

function Tile({ t, now, busy, onOpen, onPay }: { t: BoardTable; now: number; busy: boolean; onOpen: () => void; onPay: (tabId: number) => void }) {
  const me = useMe();
  const takeaway = t.kind === "takeaway";

  if (!t.tabId && t.joinedTo) {
    return (
      <button
        onClick={onOpen}
        disabled={busy}
        className="flex min-h-[136px] flex-col items-start justify-between rounded bg-white p-3 text-left shadow-[var(--shadow-card)] transition-transform active:scale-[0.98] disabled:opacity-50"
      >
        <span className="num digits rounded bg-table px-2 text-4xl leading-none font-bold text-ink">{t.label}</span>
        <span className="flex items-center gap-1 leading-[1.8] font-semibold">
          <Icon name={busy ? "hourglass" : "merge"} size={18} className="shrink-0" />
          {t.joinedTo} နဲ့ ပေါင်းထား
        </span>
      </button>
    );
  }

  if (!t.tabId) {
    return (
      <button
        onClick={onOpen}
        disabled={busy}
        className="flex min-h-[136px] flex-col items-start justify-between rounded border-2 border-dashed border-line2 p-3 text-left transition-colors disabled:opacity-50"
      >
        <span className="num digits text-4xl leading-none font-bold text-faint">{t.label}</span>
        <span className="flex items-center gap-1 font-semibold whitespace-nowrap text-mut">
          <Icon name={busy ? "hourglass" : "plus"} size={18} />
          အော်ဒါယူမယ်
        </span>
      </button>
    );
  }

  const { late } = stateOf(t, now);
  const old = fromYesterday(t, now);
  const mine = isMine(t, me.id);
  const look = takeaway ? "border-[3px] border-ink bg-white" : "bg-white shadow-[var(--shadow-card)]";
  return (
    <div className={`anim-in flex min-h-[136px] min-w-0 flex-col rounded ${look} ${late ? "ring-2 ring-late" : mine ? "ring-2 ring-table" : ""}`}>
      <button onClick={onOpen} className="flex min-w-0 flex-1 flex-col gap-1.5 p-3 text-left transition-transform active:scale-[0.98]">
        <span className="flex w-full items-start justify-between gap-2">
          {takeaway ? (
            <span className="flex items-center gap-1.5 text-xl leading-[1.8] font-bold whitespace-nowrap">
              <Icon name="bag" size={22} />
              <span className="num">{t.label}</span>
            </span>
          ) : (
            <span className="num digits rounded bg-table px-2 text-4xl leading-none font-bold text-ink">
              {t.label}
              {t.part}
            </span>
          )}
          <span className={`min-w-0 truncate pt-1 text-[15px] ${mine ? "font-bold" : "text-mut"}`}>
            {mine ? "ကိုယ့်ဟာ" : t.waiterName}
          </span>
        </span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          {old ? (
            <YesterdayPill />
          ) : (
            <span className={`num flex items-center gap-1 text-[15px] font-semibold whitespace-nowrap ${late ? "text-late" : "text-mut"}`}>
              ထိုင်တာ {sat(t.openedAt!, now)}
            </span>
          )}
          {me.canClose && t.total > 0 && <span className="num text-[15px] font-bold whitespace-nowrap">{kyat(t.total)}</span>}
        </span>
        <span className="mt-auto">
          <Pills t={t} now={now} />
        </span>
      </button>
      {canPay(t, me.canClose) && (
        <div className="px-2 pb-2">
          <PayButton onClick={() => onPay(t.tabId!)} />
        </div>
      )}
    </div>
  );
}

function SplitTile({ parts, now, onOpen, onPay }: { parts: BoardTable[]; now: number; onOpen: (t: BoardTable) => void; onPay: (tabId: number) => void }) {
  const me = useMe();
  const anyLate = parts.some((p) => stateOf(p, now).late);
  return (
    <div className={`anim-in flex min-h-[136px] min-w-0 flex-col rounded bg-white p-2 shadow-[var(--shadow-card)] ${anyLate ? "ring-2 ring-late" : ""}`}>
      <span className="num flex flex-wrap items-center gap-x-1.5 px-1 text-[15px] font-semibold text-mut">
        <Icon name="split" size={16} />
        {parts[0].label} · {parts.length} ဝိုင်း
      </span>
      <div className="mt-1 flex flex-col gap-1.5">
        {parts.map((p) => {
          return (
            <div key={p.tabId} className="flex flex-col gap-1">
              <button
                onClick={() => onOpen(p)}
                className={`flex min-h-12 min-w-0 flex-col items-start gap-1 rounded px-2 py-1.5 text-left transition-transform active:scale-[0.98] ${
                  isMine(p, me.id) ? "bg-[#fff6cf]" : "bg-canvas"
                }`}
              >
                <span className="flex w-full min-w-0 items-center gap-2">
                  <span className="num digits rounded bg-table px-1.5 text-2xl leading-none font-bold whitespace-nowrap text-ink">
                    {p.label}
                    {p.part}
                  </span>
                  {me.canClose && p.total > 0 && <span className="num text-[15px] font-bold whitespace-nowrap">{kyat(p.total)}</span>}
                </span>
                {fromYesterday(p, now) && <YesterdayPill />}
                <Pills t={p} now={now} />
              </button>
              {canPay(p, me.canClose) && <PayButton onClick={() => onPay(p.tabId!)} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Pill({ cls, icon, children }: { cls: string; icon: IconName; children: React.ReactNode }) {
  return (
    <span className={`flex max-w-full min-w-0 items-center gap-1 rounded px-2 py-0.5 text-[15px] font-semibold ${cls}`}>
      <Icon name={icon} size={16} />
      <span className="min-w-0 truncate whitespace-nowrap">{children}</span>
    </span>
  );
}
