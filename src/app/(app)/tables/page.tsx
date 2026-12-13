"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import { useMe } from "@/components/me";
import { Offline } from "@/components/offline";
import { LogoutButton, ReadyColumn } from "@/components/ready-column";
import { useFeedback } from "@/components/toast";
import { act, isOffline, useLive, useNow } from "@/lib/live";
import { clock, LATE, minutes } from "@/lib/my";
import type { BoardTable, Decision, ReadyLine } from "@/lib/views";

type Board = { tables: BoardTable[]; ready: ReadyLine[]; decided: Decision[] };

export default function Tables() {
  const { data, online } = useLive<Board>("/api/view?v=board");
  const router = useRouter();
  const me = useMe();
  const { toast } = useFeedback();
  const [opening, setOpening] = useState<number | "ta" | null>(null);

  // a split table comes back as one row per part, the tile shows them together
  const groups: BoardTable[][] = [];
  for (const t of data?.tables ?? []) {
    const last = groups.at(-1);
    if (last && last[0].id === t.id) last.push(t);
    else groups.push([t]);
  }

  async function go(t: BoardTable) {
    if (opening !== null) return;
    if (isOffline()) return toast("လိုင်းပြတ်နေလို့ မသွားရသေးဘူး", { kind: "alert" });
    if (t.tabId) return router.push(`/tab/${t.tabId}`);
    setOpening(t.id);
    try {
      const r = await act<{ tabId: number }>({ type: "open", tableId: t.id });
      router.push(`/tab/${r.tabId}`);
    } catch {
      toast("မဖွင့်ရဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" });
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
      toast("မဖွင့်ရဘူး။ ပြန်နှိပ်ပါ", { kind: "alert" });
      setOpening(null);
    }
  }

  const head = "flex h-12 shrink-0 items-center gap-1.5 rounded border border-line2 bg-white px-3.5 font-semibold whitespace-nowrap";

  return (
    <main className="grid h-full grid-cols-1 lg:grid-cols-[minmax(280px,25vw)_minmax(0,1fr)]">
      <Offline online={online} />
      <ReadyColumn ready={data?.ready} decided={data?.decided} active="tables" />
      <section className="flex min-h-0 min-w-0 flex-col">
        <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-white px-4 py-2">
          <h1 className="text-2xl leading-[1.7] font-bold whitespace-nowrap">စားပွဲတွေ</h1>
          <div className="hidden flex-wrap gap-2 text-[15px] xl:flex">
            <Key cls="bg-wait-light text-wait" icon="pot">လုပ်နေတုန်း</Key>
            <Key cls="bg-ready-light text-ready" icon="cloche">ရပြီ</Key>
            <Key cls="bg-late-light text-late" icon="clock">ကြာနေပြီ</Key>
          </div>
          <div className="flex-1" />
          <div className="flex flex-wrap items-center gap-2">
            {me.role === "owner" && (
              <a href="/admin" className={head}>
                <Icon name="menu" size={20} />
                မီနူး
              </a>
            )}
            {(me.role === "owner" || me.role === "cashier") && (
              <>
                <a href="/kitchen?s=food" className={head}>
                  မီးဖိုချောင်
                </a>
                <a href="/kitchen?s=drink" className={head}>
                  လက်ဖက်ရည်
                </a>
              </>
            )}
            <LogoutButton className={`${head} lg:hidden`} />
            <button
              onClick={takeaway}
              disabled={opening !== null}
              className="flex h-12 shrink-0 items-center gap-2 rounded bg-brand px-5 text-lg font-bold whitespace-nowrap text-white disabled:opacity-60"
            >
              <Icon name="bag" size={22} />
              ပါဆယ်အသစ်
            </button>
          </div>
        </header>
        <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3 overflow-y-auto p-4 pb-24 lg:pb-4">
          {groups.map((g) =>
            g.length > 1 ? (
              <SplitTile key={`s${g[0].id}`} parts={g} onOpen={go} />
            ) : (
              <Tile key={g[0].tabId ?? `t${g[0].id}`} t={g[0]} busy={opening === g[0].id} onOpen={() => go(g[0])} />
            ),
          )}
        </div>
      </section>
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

function stateOf(t: BoardTable, now: number) {
  const late = t.oldestWaitingAt !== null && t.waiting > 0 && minutes(t.oldestWaitingAt, now) >= LATE.kitchen;
  return { late, lateMins: late ? minutes(t.oldestWaitingAt!, now) : 0 };
}

function Pills({ t, now }: { t: BoardTable; now: number }) {
  const { late, lateMins } = stateOf(t, now);
  return (
    <span className="flex flex-wrap gap-1.5">
      {late && (
        <Pill cls="bg-late text-white" icon="clock">
          {lateMins} မိနစ် ကြာပြီ
        </Pill>
      )}
      {t.ready > 0 && (
        <Pill cls="bg-ready-light text-ready" icon="cloche">
          {t.ready} ရပြီ
        </Pill>
      )}
      {t.waiting > 0 && !late && (
        <Pill cls="bg-wait-light text-wait" icon="pot">
          {t.waiting} လုပ်နေ
        </Pill>
      )}
      {t.waiting + t.ready === 0 &&
        (t.served > 0 ? (
          <Pill cls="text-mut" icon="checkCircle">
            အကုန်ပေးပြီး
          </Pill>
        ) : (
          <Pill cls="text-mut" icon="plus">
            မမှာရသေး
          </Pill>
        ))}
    </span>
  );
}

function Tile({ t, busy, onOpen }: { t: BoardTable; busy: boolean; onOpen: () => void }) {
  const me = useMe();
  const now = useNow();
  const takeaway = t.kind === "takeaway";

  if (!t.tabId) {
    return (
      <button
        onClick={onOpen}
        disabled={busy}
        className="flex min-h-[136px] flex-col items-start justify-between rounded border-2 border-dashed border-line2 p-3 text-left transition-colors disabled:opacity-50"
      >
        <span className="num text-4xl leading-[1.25] font-bold text-faint">{t.label}</span>
        <span className="flex items-center gap-1 font-semibold whitespace-nowrap text-mut">
          <Icon name={busy ? "hourglass" : "plus"} size={18} />
          အော်ဒါယူမယ်
        </span>
      </button>
    );
  }

  const { late } = stateOf(t, now);
  const mine = t.waiterId === me.id;
  return (
    <button
      onClick={onOpen}
      className={`anim-in flex min-h-[136px] min-w-0 flex-col gap-1.5 rounded bg-white p-3 text-left shadow-[var(--shadow-card)] ${
        late ? "ring-2 ring-late" : mine ? "ring-2 ring-table" : ""
      }`}
    >
      <span className="flex w-full items-start justify-between gap-2">
        {takeaway ? (
          <span className="flex items-center gap-1.5 text-xl leading-[1.6] font-bold whitespace-nowrap">
            <Icon name="bag" size={20} />
            ပါဆယ် {t.label}
          </span>
        ) : (
          <span className="num text-4xl leading-[1.25] font-bold">
            {t.label}
            {t.part}
          </span>
        )}
        <span className={`min-w-0 truncate pt-1 text-[15px] ${mine ? "font-bold" : "text-mut"}`}>{mine ? "ကိုယ့်ဟာ" : t.waiterName}</span>
      </span>
      <span className={`num flex items-center gap-1 text-[15px] font-semibold whitespace-nowrap ${late ? "text-late" : "text-mut"}`}>
        <Icon name="clock" size={16} />
        {clock(t.openedAt!, now)}
      </span>
      <span className="mt-auto">
        <Pills t={t} now={now} />
      </span>
    </button>
  );
}

function SplitTile({ parts, onOpen }: { parts: BoardTable[]; onOpen: (t: BoardTable) => void }) {
  const me = useMe();
  const now = useNow();
  const anyLate = parts.some((p) => stateOf(p, now).late);
  return (
    <div className={`anim-in flex min-h-[136px] min-w-0 flex-col rounded bg-white p-2 shadow-[var(--shadow-card)] ${anyLate ? "ring-2 ring-late" : ""}`}>
      <span className="num flex items-center gap-1.5 px-1 text-[15px] font-semibold text-mut">
        <Icon name="split" size={16} />
        စားပွဲ {parts[0].label} · {parts.length} ဝိုင်း
      </span>
      <div className="mt-1 flex flex-col gap-1.5">
        {parts.map((p) => (
          <button
            key={p.tabId}
            onClick={() => onOpen(p)}
            className={`flex min-h-12 items-center gap-2 rounded px-2 py-1 text-left ${p.waiterId === me.id ? "bg-[#fff6cf]" : "bg-canvas"}`}
          >
            <span className="num text-2xl font-bold whitespace-nowrap">
              {p.label}
              {p.part}
            </span>
            <span className="min-w-0 flex-1">
              <Pills t={p} now={now} />
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Pill({ cls, icon, children }: { cls: string; icon: IconName; children: React.ReactNode }) {
  return (
    <span className={`flex items-center gap-1 rounded px-2 py-0.5 text-[15px] font-semibold whitespace-nowrap ${cls}`}>
      <Icon name={icon} size={16} />
      {children}
    </span>
  );
}
