"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { useEscape } from "@/components/sheet";
import { MAX_QTY } from "@/lib/draft";
import { kyat } from "@/lib/my";
import { QtySheet } from "./sheets";
import type { MenuItem } from "@/lib/views";

export type Picked = { optionIds: number[]; note: string; qty: number; parcel: boolean };

// start on the usual choice. with no usual one (which noodle), or if it ran out, leave the
// question open so the waiter has to ask the customer instead of sending a guess
function startChoice(item: MenuItem, given?: number[]) {
  const out: number[] = [];
  for (const g of item.groups) {
    const had = g.options.filter((o) => !o.soldOut && (given ? given.includes(o.id) : o.isDefault));
    if (g.multi) out.push(...had.map((o) => o.id));
    else if (had[0]) out.push(had[0].id);
  }
  return out;
}

export function Picker({
  item,
  quickNotes,
  start,
  parcelByDefault,
  confirmLabel,
  warning,
  hint,
  onDone,
  onClose,
}: {
  item: MenuItem;
  quickNotes: string[];
  start?: Partial<Picked>;
  parcelByDefault: boolean;
  confirmLabel: string;
  warning?: string;
  hint?: string;
  onDone: (p: Picked) => void;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<number[]>(() => startChoice(item, start?.optionIds));
  const [note, setNote] = useState(start?.note ?? "");
  const [qty, setQty] = useState(start?.qty ?? 1);
  const [parcel, setParcel] = useState(start?.parcel ?? parcelByDefault);
  const [typing, setTyping] = useState(false);
  useEscape(onClose);

  const unit =
    item.price +
    item.groups.flatMap((g) => g.options).reduce((s, o) => s + (chosen.includes(o.id) ? o.price : 0), 0) +
    (parcel ? item.parcelExtra : 0);
  const missing = item.groups.filter((g) => !g.multi && !g.options.some((o) => chosen.includes(o.id)));

  function pick(groupId: number, optionId: number, multi: boolean) {
    const ids = item.groups.find((g) => g.id === groupId)!.options.map((o) => o.id);
    if (multi) setChosen((c) => (c.includes(optionId) ? c.filter((x) => x !== optionId) : [...c, optionId]));
    else setChosen((c) => [...c.filter((x) => !ids.includes(x)), optionId]);
  }

  const notes = note.split("၊").map((p) => p.trim()).filter(Boolean);
  function toggleNote(t: string) {
    setNote((notes.includes(t) ? notes.filter((p) => p !== t) : [...notes, t]).join("၊ "));
  }

  const seg = (on: boolean) =>
    `flex min-h-14 flex-1 items-center justify-center gap-2 rounded border-2 px-3 text-lg font-semibold whitespace-nowrap ${
      on ? "border-ink bg-ink text-white" : "border-line bg-white"
    }`;

  return (
    <>
    <div className="anim-fade fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-3" onClick={onClose}>
      <div
        className="anim-pop flex max-h-[94vh] w-[760px] max-w-full flex-col rounded bg-white shadow-[var(--shadow-pop)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-3">
          <div className="min-w-0">
            <h2 className="text-2xl leading-[1.8] font-bold">{item.name}</h2>
            <p className="num text-lg text-mut">{kyat(unit)} ကျပ်</p>
          </div>
          <button onClick={onClose} className="flex min-h-14 w-14 shrink-0 items-center justify-center rounded bg-canvas" aria-label="ပိတ်မယ်">
            <Icon name="x" size={26} />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {warning && <p className="rounded bg-alert px-3 py-2 font-semibold text-white">{warning}</p>}
          {hint && <p className="text-mut">{hint}</p>}
          {item.slow > 0 && <p className="rounded border border-ink px-3 py-2 font-semibold">{item.slow} မိနစ်လောက် ကြာမယ်။ ဧည့်သည်ကို ပြောပါ</p>}

          <div className="flex gap-2">
            <button onClick={() => setParcel(false)} className={seg(!parcel)}>
              <Icon name="dine" size={22} />
              ဆိုင်မှာစား
            </button>
            <button onClick={() => setParcel(true)} className={seg(parcel)}>
              <Icon name="bag" size={22} />
              ပါဆယ်
              {item.parcelExtra > 0 && <span className={`num text-[15px] font-normal ${parcel ? "text-white/80" : "text-mut"}`}>+{kyat(item.parcelExtra)}</span>}
            </button>
          </div>

          {item.groups.map((g) => (
            <div key={g.id}>
              <p className="mb-2 font-semibold text-mut">
                {g.name}
                {g.multi && <span className="font-normal"> · ကြိုက်သလောက် ရွေး</span>}
              </p>
              <div className="flex flex-wrap gap-2">
                {g.options.map((o) => {
                  const on = chosen.includes(o.id);
                  return (
                    <button
                      key={o.id}
                      disabled={o.soldOut}
                      onClick={() => pick(g.id, o.id, g.multi)}
                      className={`flex min-h-14 min-w-[112px] items-center justify-center gap-1.5 rounded border-2 px-4 text-lg font-semibold whitespace-nowrap ${
                        o.soldOut
                          ? "border-dashed border-line2 bg-canvas text-faint line-through"
                          : on
                            ? "border-ink bg-ink text-white"
                            : "border-line bg-white"
                      }`}
                    >
                      {on && <Icon name="check" size={20} />}
                      {o.name}
                      {o.soldOut ? (
                        <span className="text-[15px] font-normal no-underline">ကုန်ပြီ</span>
                      ) : (
                        o.price !== 0 && <span className={`num text-[15px] font-normal ${on ? "text-white/80" : "text-mut"}`}>{o.price > 0 ? "+" : ""}{kyat(o.price)}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <div>
            <p className="mb-2 font-semibold text-mut">မှတ်ချက်</p>
            <div className="mb-2 flex flex-wrap gap-2">
              {quickNotes.map((t) => {
                const on = notes.includes(t);
                return (
                  <button
                    key={t}
                    onClick={() => toggleNote(t)}
                    className={`flex min-h-12 items-center gap-1 rounded border-2 px-3.5 font-semibold whitespace-nowrap ${on ? "border-note bg-note-light text-note" : "border-line bg-white"}`}
                  >
                    {on && <Icon name="check" size={18} />}
                    {t}
                  </button>
                );
              })}
            </div>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="တခြား မှတ်ချက် ရေးပါ"
              className="w-full rounded border-2 border-line px-3 py-2.5 leading-[1.9] outline-none focus:border-note"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line px-5 py-3">
          <div className="flex shrink-0 items-center justify-between overflow-hidden max-sm:w-full rounded border-2 border-line">
            <button onClick={() => setQty(Math.max(1, qty - 1))} className="flex min-h-16 w-16 items-center justify-center" aria-label="လျှော့">
              <Icon name="minus" size={24} />
            </button>
            <button onClick={() => setTyping(true)} className="num min-h-16 w-14 text-center text-2xl font-bold underline decoration-line2 decoration-2 underline-offset-4" aria-label="အရေအတွက် ပြင်မယ်">
              {qty}
            </button>
            <button onClick={() => setQty(Math.min(MAX_QTY, qty + 1))} className="flex min-h-16 w-16 items-center justify-center" aria-label="တိုး">
              <Icon name="plus" size={24} />
            </button>
          </div>
          <button
            disabled={missing.length > 0}
            onClick={() => onDone({ optionIds: chosen, note: note.trim(), qty, parcel })}
            className="flex min-h-16 min-w-0 flex-1 basis-60 items-center justify-center gap-2 rounded bg-brand px-3 text-xl font-bold whitespace-nowrap text-white disabled:bg-line2"
          >
            <Icon name="check" size={24} />
            {missing.length ? `${missing[0].name} ရွေးပါ` : confirmLabel}
          </button>
        </div>
      </div>
    </div>
    {typing && <QtySheet name={item.name} value={qty} onDone={(n) => { setQty(n); setTyping(false); }} onClose={() => setTyping(false)} />}
    </>
  );
}
