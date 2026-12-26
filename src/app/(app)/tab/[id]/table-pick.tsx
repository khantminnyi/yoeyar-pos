"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { TableBadge } from "@/components/ready-column";
import { Sheet } from "@/components/sheet";
import { useFeedback } from "@/components/toast";
import { act, ActError, useLive } from "@/lib/live";
import { kyat, tableName } from "@/lib/my";
import type { BoardTable, TabView } from "@/lib/views";

export type Moved = { msg: string; path: string | null; undo?: () => Promise<unknown>; undoLabel?: string };

export function TablePick({ mode, tab, hasDraft, onClose, onDone }: { mode: "move" | "merge"; tab: TabView; hasDraft: boolean; onClose: () => void; onDone: (m: Moved) => void }) {
  const { data } = useLive<{ tables: BoardTable[] }>("/api/view?v=board");
  const { confirm } = useFeedback();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const here = tableName(tab.label, tab.kind);
  const free = (data?.tables ?? []).filter((t) => !t.tabId && !t.joinedTo && t.kind === "table");
  const open = (data?.tables ?? []).filter((t) => !!t.tabId && t.tabId !== tab.tabId);
  // a parcel has nobody sitting down, so no extra table for it
  const groups = (mode === "move" ? [{ title: null, list: free }] : [{ title: "လူရှိတဲ့ စားပွဲ", list: open }, { title: "လွတ်တဲ့ စားပွဲ", list: tab.kind === "table" ? free : [] }]).filter((g) => g.list.length);

  async function pick(t: BoardTable) {
    if (busy) return;
    const there = tableName(`${t.label}${t.part ?? ""}`, t.kind);
    const sure = await confirm(
      mode === "move"
        ? { title: `${here} ကနေ ${there} ကို ရွှေ့မလား`, body: "အော်ဒါတွေ အကုန် လိုက်သွားမယ်။", ok: "ရွှေ့မယ်", icon: "move" }
        : !t.tabId
          ? { title: `${here} နဲ့ ${there} ပေါင်းမလား`, body: "အော်ဒါရော ဘီလ်ရော တစ်ခုတည်း ဖြစ်မယ်။", ok: "ပေါင်းမယ်", icon: "merge" }
          : {
            title: `${here} ကို ${there} နဲ့ ပေါင်းမလား`,
            body: `${here} ရဲ့ အော်ဒါတွေ ${there} ထဲ ရောက်သွားမယ်။ ဘီလ် တစ်ခုတည်း ဖြစ်မယ်။${hasDraft ? " မပို့ရသေးတာတွေလည်း လိုက်သွားမယ်။" : ""}`,
            ok: "ပေါင်းမယ်",
            icon: "merge",
          },
    );
    if (!sure) return;
    setBusy(true);
    try {
      if (mode === "move") {
        await act({ type: "move", tabId: tab.tabId, toTableId: t.id });
        onDone({
          msg: `${here} ကနေ ${there} ကို ရွှေ့ပြီးပြီ`,
          path: null,
          undo: async () => {
            await act({ type: "move", tabId: tab.tabId, toTableId: tab.tableId });
            for (const j of tab.joined) await act({ type: "join", tabId: tab.tabId, tableId: j.id });
          },
        });
      } else if (!t.tabId) {
        await act({ type: "join", tabId: tab.tabId, tableId: t.id });
        onDone({ msg: `${here} နဲ့ ${there} ပေါင်းပြီးပြီ`, path: null, undo: () => act({ type: "unjoin", tabId: tab.tabId, tableId: t.id }), undoLabel: "မပေါင်းတော့ဘူး" });
      } else {
        await act({ type: "merge", tabId: tab.tabId, intoTabId: t.tabId });
        onDone({ msg: `${here} ကို ${there} နဲ့ ပေါင်းပြီးပြီ`, path: `/tab/${t.tabId}` });
      }
    } catch (e) {
      const code = e instanceof ActError ? e.code : null;
      setErr(code === "table_busy" ? "အဲ့စားပွဲမှာ လူရှိသွားပြီ။ တခြားတစ်လုံး ရွေးပါ" : code === "tab_closed" ? "ဒီစားပွဲ ပိတ်သွားပြီ" : "မသွားဘူး။ ပြန်နှိပ်ပါ");
      setBusy(false);
    }
  }

  return (
    <Sheet title={mode === "move" ? "ဘယ်စားပွဲကို ရွှေ့မလဲ" : "ဘယ်စားပွဲနဲ့ ပေါင်းမလဲ"} onClose={onClose} width={680}>
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded bg-canvas px-3 py-2.5">
        <TableBadge label={tab.label} kind={tab.kind} />
        <Icon name={mode === "move" ? "move" : "merge"} size={24} className="text-brand-dark" />
        <span className="min-w-0 flex-1 leading-[1.8] font-semibold">
          {mode === "move" ? `${here} ကို အောက်က လွတ်တဲ့ စားပွဲတစ်လုံးကို ရွှေ့မယ်` : `${here} ကို အောက်က စားပွဲတစ်လုံးနဲ့ ပေါင်းမယ်`}
        </span>
      </div>
      {err && <p className="mb-3 rounded bg-alert px-3 py-2 font-semibold text-white">{err}</p>}
      {!data && <p className="py-6 text-center text-mut">ခဏစောင့်ပါ</p>}
      {data && groups.length === 0 && <p className="py-6 text-center text-mut">{mode === "move" ? "လွတ်တဲ့ စားပွဲ မရှိဘူး" : "ပေါင်းစရာ စားပွဲ မရှိဘူး"}</p>}
      {groups.map((g) => (
        <div key={g.title} className="mb-4 last:mb-0">
          {g.title && <p className="mb-1.5 leading-[1.8] font-semibold text-mut">{g.title}</p>}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-2.5">
            {g.list.map((t) => (
              <button
                key={t.tabId ?? `t${t.id}`}
                disabled={busy}
                onClick={() => pick(t)}
                className="num flex min-h-20 flex-col items-center justify-center rounded bg-canvas px-2 py-1 transition-transform active:scale-[0.98] disabled:opacity-50"
              >
                {t.kind === "takeaway" ? (
                  <span className="flex items-center gap-1 text-xl font-bold whitespace-nowrap">
                    <Icon name="bag" size={18} />
                    {t.label}
                  </span>
                ) : (
                  <span className="text-3xl font-bold whitespace-nowrap">{`${t.label}${t.part ?? ""}`}</span>
                )}
                {t.tabId && <span className="text-[15px] leading-[1.8] whitespace-nowrap text-mut">{kyat(t.total)}</span>}
                {t.waiterName && <span className="max-w-full truncate text-[15px] leading-[1.8] text-mut">{t.waiterName}</span>}
              </button>
            ))}
          </div>
        </div>
      ))}
    </Sheet>
  );
}
