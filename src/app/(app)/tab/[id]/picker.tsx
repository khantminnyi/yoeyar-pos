"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { kyat } from "@/lib/my";
import type { MenuItem } from "@/lib/views";

export type Picked = { optionIds: number[]; note: string; qty: number };

export function Picker({
  item,
  quickNotes,
  start,
  confirmLabel,
  warning,
  onDone,
  onClose,
}: {
  item: MenuItem;
  quickNotes: string[];
  start?: Partial<Picked>;
  confirmLabel: string;
  warning?: string;
  onDone: (p: Picked) => void;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<number[]>(
    () => start?.optionIds ?? item.groups.flatMap((g) => g.options.filter((o) => o.isDefault).map((o) => o.id)),
  );
  const [note, setNote] = useState(start?.note ?? "");
  const [qty, setQty] = useState(start?.qty ?? 1);

  const unit =
    item.price +
    item.groups.flatMap((g) => g.options).reduce((s, o) => s + (chosen.includes(o.id) ? o.price : 0), 0);

  function pick(groupId: number, optionId: number, multi: boolean) {
    const group = item.groups.find((g) => g.id === groupId)!;
    const ids = group.options.map((o) => o.id);
    if (multi) {
      setChosen((c) => (c.includes(optionId) ? c.filter((x) => x !== optionId) : [...c, optionId]));
    } else {
      setChosen((c) => [...c.filter((x) => !ids.includes(x)), optionId]);
    }
  }

  function toggleNote(t: string) {
    const parts = note.split("၊").map((p) => p.trim()).filter(Boolean);
    const next = parts.includes(t) ? parts.filter((p) => p !== t) : [...parts, t];
    setNote(next.join("၊ "));
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/35" onClick={onClose}>
      <div className="flex max-h-[92vh] w-[640px] flex-col rounded bg-white" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between border-b border-line px-5 py-3">
          <div>
            <h2 className="text-xl font-bold">{item.name}</h2>
            <p className="num text-mut">{kyat(unit)} ကျပ်</p>
          </div>
          <button onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded border border-line2" aria-label="ပိတ်မယ်">
            <Icon name="x" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {warning && <p className="rounded bg-cancel-light px-3 py-2 text-[14px] font-semibold text-cancel">{warning}</p>}
          {item.groups.map((g) => (
            <div key={g.id}>
              <p className="mb-1.5 text-[14px] font-semibold text-mut">{g.name}</p>
              <div className="flex flex-wrap gap-2">
                {g.options.map((o) => {
                  const on = chosen.includes(o.id);
                  return (
                    <button
                      key={o.id}
                      onClick={() => pick(g.id, o.id, g.multi)}
                      className={`flex min-w-[96px] items-center justify-center gap-1.5 rounded border px-4 py-2 font-semibold ${
                        on ? "border-brand bg-brand-light text-brand-dark shadow-[inset_0_0_0_1px_var(--color-brand)]" : "border-line2 bg-white"
                      }`}
                    >
                      {g.multi && on && <Icon name="check" size={16} />}
                      {o.name}
                      {o.price > 0 && <span className="num text-[13px] font-normal text-mut">+{kyat(o.price)}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <div>
            <p className="mb-1.5 text-[14px] font-semibold text-mut">မှတ်ချက်</p>
            <div className="mb-2 flex flex-wrap gap-2">
              {quickNotes.map((t) => {
                const on = note.split("၊").map((p) => p.trim()).includes(t);
                return (
                  <button
                    key={t}
                    onClick={() => toggleNote(t)}
                    className={`rounded border px-3 py-1.5 font-semibold ${on ? "border-note bg-note-light text-note" : "border-line2 bg-white"}`}
                  >
                    {t}
                  </button>
                );
              })}
            </div>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="တခြား မှတ်ချက် ရေးပါ"
              className="w-full rounded border border-line2 px-3 py-2 leading-[1.9] outline-none focus:border-note"
            />
          </div>
        </div>

        <div className="flex items-center gap-3 border-t border-line px-5 py-3">
          <div className="flex items-center rounded border border-line2">
            <button onClick={() => setQty(Math.max(1, qty - 1))} className="flex h-12 w-12 items-center justify-center" aria-label="လျှော့">
              <Icon name="minus" />
            </button>
            <span className="num w-12 border-x border-line2 text-center text-xl leading-[48px] font-bold">{qty}</span>
            <button onClick={() => setQty(qty + 1)} className="flex h-12 w-12 items-center justify-center" aria-label="တိုး">
              <Icon name="plus" />
            </button>
          </div>
          <button
            onClick={() => onDone({ optionIds: chosen, note: note.trim(), qty })}
            className="flex h-12 flex-1 items-center justify-center gap-2 rounded bg-brand text-lg font-bold text-white"
          >
            <Icon name="check" size={20} />
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
