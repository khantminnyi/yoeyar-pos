"use client";

import { groupLines } from "@/lib/lines";
import { kyat } from "@/lib/my";
import type { Line, PayMethod } from "@/lib/views";
import { Chips } from "./chips";
import { Icon } from "./icons";

export function billOf(lines: Line[]) {
  return lines.filter((l) => l.status !== "cancelled").reduce((s, l) => s + l.unitPrice * l.qty, 0);
}

export function BillLines({ lines, onPick }: { lines: Line[]; onPick?: (l: Line) => void }) {
  return (
    <ul className="divide-y divide-line">
      {groupLines(lines).map((l) => {
        const off = l.takenOff ?? 0;
        const pickable = !!onPick && l.qty > 0 && l.status === "served";
        const body = (
          <>
            {l.qty > 0 && (
              <div className="flex items-start gap-3">
                <span className="num w-9 shrink-0 text-right text-lg font-bold">{l.qty}</span>
                <div className="min-w-0 flex-1">
                  <p className="leading-[1.8] font-semibold break-words">{l.name}</p>
                  <Chips options={l.options} note={null} parcel={l.parcel} />
                </div>
                <div className="shrink-0 text-right leading-[1.8]">
                  <p className="num font-semibold whitespace-nowrap">{kyat(l.unitPrice * l.qty)}</p>
                  {l.qty > 1 && <p className="num text-[13px] text-mut">{kyat(l.unitPrice)} စီ</p>}
                </div>
              </div>
            )}
            {off > 0 && (
              <div className={`flex items-start gap-3 text-mut ${l.qty > 0 ? "mt-0.5" : ""}`}>
                <span className="num w-9 shrink-0 text-right font-semibold line-through">{off}</span>
                <div className="min-w-0 flex-1 leading-[1.8]">
                  <p className="break-words line-through">{l.name}</p>
                  <p className="text-[13px] break-words">ဘီလ်ကနေ ဖယ်ထားတယ်{l.offWhy && ` · ${l.offWhy}`}</p>
                </div>
                <p className="num shrink-0 leading-[1.8] whitespace-nowrap line-through">{kyat(l.unitPrice * off)}</p>
              </div>
            )}
          </>
        );
        return (
          <li key={l.id}>
            {pickable ? (
              <button onClick={() => onPick(l)} className="block w-full py-2 text-left transition-colors active:bg-canvas">
                {body}
              </button>
            ) : (
              <div className="py-2">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function MethodButtons({ methods, value, onPick }: { methods: PayMethod[]; value: number | null; onPick: (m: PayMethod) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
      {methods.map((m) => {
        const on = value === m.id;
        return (
          <button
            key={m.id}
            onClick={() => onPick(m)}
            aria-pressed={on}
            className={`flex min-h-16 items-center justify-center gap-2 rounded border-2 px-3 py-2 text-lg font-bold transition-[transform,colors] active:scale-[0.97] ${
              on ? "border-ink bg-ink text-white" : "border-line2 bg-white text-ink"
            }`}
          >
            <Icon name={m.cash ? "cash" : "phone"} size={22} />
            <span className="leading-[1.8]">{m.name}</span>
          </button>
        );
      })}
    </div>
  );
}
