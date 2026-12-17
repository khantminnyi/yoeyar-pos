"use client";

import { useState } from "react";
import { Chips } from "@/components/chips";
import { Icon } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { act } from "@/lib/live";
import { clampQty, MAX_QTY } from "@/lib/draft";
import type { Line, TabView } from "@/lib/views";

// big orders: type the number or step by 5, so nobody taps + thirty times
export function QtySheet({ name, value, onDone, onClose }: { name?: string; value: number; onDone: (qty: number) => void; onClose: () => void }) {
  const [text, setText] = useState(String(value));
  const qty = Number(text);
  const valid = Number.isInteger(qty) && qty >= 1 && qty <= MAX_QTY;
  const step = (by: number) => setText(String(clampQty((valid ? qty : value) + by)));
  const stepBtn = "flex min-h-14 flex-1 items-center justify-center rounded border border-line2 text-xl font-bold whitespace-nowrap transition-transform active:scale-[0.98]";
  return (
    <Sheet title="ဘယ်နှစ်ခု" onClose={onClose} width={420}>
      {name && <p className="mb-3 text-lg leading-[1.8] font-semibold">{name}</p>}
      <input
        value={text}
        inputMode="numeric"
        onChange={(e) => setText(e.target.value.replace(/\D/g, "").slice(0, 2))}
        onFocus={(e) => e.target.select()}
        aria-label="အရေအတွက်"
        className="num w-full rounded border-2 border-line px-3 py-2 text-center text-4xl font-bold outline-none focus:border-ink"
      />
      <p className="mt-1.5 text-center text-[15px] leading-[1.8] text-mut">1 ကနေ {MAX_QTY} အထိ</p>
      <div className="mt-3 flex gap-2">
        <button onClick={() => step(-5)} className={`num ${stepBtn}`}>
          -5
        </button>
        <button onClick={() => step(-1)} className={`num ${stepBtn}`} aria-label="လျှော့">
          <Icon name="minus" size={22} />
        </button>
        <button onClick={() => step(1)} className={`num ${stepBtn}`} aria-label="တိုး">
          <Icon name="plus" size={22} />
        </button>
        <button onClick={() => step(5)} className={`num ${stepBtn}`}>
          +5
        </button>
      </div>
      <button
        disabled={!valid}
        onClick={() => onDone(qty)}
        className="mt-4 flex min-h-14 w-full items-center justify-center gap-2 rounded bg-brand text-lg font-bold whitespace-nowrap text-white disabled:bg-line2"
      >
        <Icon name="check" size={20} />
        {valid ? `${qty} ခု` : "ဂဏန်း ရိုက်ပါ"}
      </button>
    </Sheet>
  );
}

export function CancelSheet({ line, onClose, onAsk }: { line: Line; onClose: () => void; onAsk: (qty: number) => Promise<void> }) {
  const left = line.qty - line.pendingCancel;
  const [qty, setQty] = useState(left);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet title="ဖျက်မယ်" onClose={onClose} width={500}>
      <p className="text-xl leading-[1.8] font-semibold">{line.name}</p>
      <Chips options={line.options} note={line.note} parcel={line.parcel} />
      <p className="mt-3 text-mut">မလုပ်ရသေးရင် ဖျက်မယ်။ လုပ်ပြီးသားဆိုရင် ဘီလ်ထဲ ကျန်မယ်။</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {left > 1 && (
          <div className="flex shrink-0 items-center justify-between overflow-hidden rounded border border-line2 max-sm:w-full">
            <button onClick={() => setQty(Math.max(1, qty - 1))} className="flex min-h-14 w-14 items-center justify-center" aria-label="လျှော့">
              <Icon name="minus" />
            </button>
            <span className="num w-12 text-center text-2xl font-bold">{qty}</span>
            <button onClick={() => setQty(Math.min(left, qty + 1))} className="flex min-h-14 w-14 items-center justify-center" aria-label="တိုး">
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
          className="flex min-h-14 min-w-0 flex-1 basis-56 items-center justify-center gap-2 rounded bg-cancel px-3 text-lg font-bold whitespace-nowrap text-white disabled:opacity-60"
        >
          <Icon name="trash" size={20} />
          {qty} ခု ဖျက်ဖို့ ပြောမယ်
        </button>
      </div>
    </Sheet>
  );
}

export function NoteSheet({ tab, onClose, onSaved }: { tab: TabView; onClose: () => void; onSaved: (cleared: boolean) => void }) {
  const [note, setNote] = useState(tab.note ?? "");
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState(false);
  async function save(value: string | null) {
    if (busy) return;
    setBusy(true);
    try {
      await act({ type: "note", tabId: tab.tabId, note: value });
      onSaved(value === null);
    } catch (e) {
      console.warn("note not saved", e);
      setErr(true);
      setBusy(false);
    }
  }
  return (
    <Sheet title="စားပွဲ မှတ်ချက်" onClose={onClose} width={560}>
      <p className="mb-3 text-mut">ဒီမှတ်ချက် မီးဖိုချောင်ရော လက်ဖက်ရည် ကောင်တာမှာရော ပေါ်မယ်</p>
      <div className="mb-3 flex flex-wrap gap-2">
        {["အတူတူ ချပေး", "ကလေးပါတယ်", "အမြန်လိုတယ်"].map((t) => (
          <button
            key={t}
            onClick={() => setNote(t)}
            className={`min-h-12 rounded border-2 px-4 font-semibold whitespace-nowrap ${note === t ? "border-note bg-note-light text-note" : "border-line"}`}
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
      {err && <p className="mt-3 rounded bg-alert px-3 py-2 font-semibold text-white">မသိမ်းရသေးဘူး။ ပြန်နှိပ်ပါ</p>}
      <div className="mt-4 flex gap-2">
        {tab.note && (
          <button
            disabled={busy}
            onClick={() => save(null)}
            className="flex min-h-14 items-center gap-2 rounded border border-line2 px-4 font-semibold whitespace-nowrap disabled:opacity-60"
          >
            <Icon name="trash" size={18} />
            ဖယ်မယ်
          </button>
        )}
        <button
          disabled={busy}
          onClick={() => save(note.trim() || null)}
          className="flex min-h-14 flex-1 items-center justify-center gap-2 rounded bg-brand text-lg font-bold whitespace-nowrap text-white disabled:opacity-60"
        >
          <Icon name="check" size={20} />
          သိမ်းမယ်
        </button>
      </div>
    </Sheet>
  );
}
