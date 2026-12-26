"use client";

import { useEffect, useRef } from "react";
import { Icon } from "@/components/icons";
import { itemOut } from "@/lib/draft";
import { kyat } from "@/lib/my";
import type { MenuItem } from "@/lib/views";

export const POPULAR = -1;

type Cat = { id: number; name: string };

// one row that scrolls sideways, the open category always scrolls into view
export function CategoryStrip({ cats, cat, counts, onPick }: { cats: Cat[]; cat: number; counts: Map<number, number>; onPick: (id: number) => void }) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    row.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [cat, cats.length]);
  return (
    <div className="relative border-b border-line bg-white">
      <div ref={row} className="flex gap-2 overflow-x-auto px-3 py-2.5 pr-10">
        {[{ id: POPULAR, name: "လူကြိုက်များ" }, ...cats].map((c) => {
          const n = counts.get(c.id) ?? 0;
          return (
            <button
              key={c.id}
              onClick={() => onPick(c.id)}
              aria-current={cat === c.id}
              className={`relative flex min-h-12 shrink-0 items-center gap-1.5 rounded px-4 text-[17px] font-semibold whitespace-nowrap transition-colors ${
                cat === c.id ? "bg-ink text-white" : "bg-canvas text-ink"
              }`}
            >
              {c.id === POPULAR && <Icon name="star" size={18} />}
              {c.name}
              {n > 0 && (
                <span className={`num digits flex min-h-6 min-w-6 items-center justify-center rounded px-1 text-[15px] leading-none font-bold ${cat === c.id ? "bg-white text-ink" : "bg-ink text-white"}`}>
                  {n}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-white to-transparent" />
    </div>
  );
}

export function ItemGrid({ items, counts, onTap }: { items: MenuItem[]; counts: Map<number, number>; onTap: (i: MenuItem) => void }) {
  return (
    <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5 overflow-y-auto p-3 pb-24 lg:pb-3">
      {items.length === 0 && <p className="col-span-full py-10 text-center text-mut">ဒီမှာ ဘာမှ မရှိသေးဘူး</p>}
      {items.map((i) => {
        const n = counts.get(i.id) ?? 0;
        const out = itemOut(i);
        const someOut = !out && i.groups.some((g) => g.options.some((o) => o.soldOut));
        return (
          <button
            key={i.id}
            onClick={() => onTap(i)}
            disabled={out}
            className={`relative flex min-h-[104px] flex-col justify-between gap-1 rounded p-3 text-left transition-[transform,box-shadow] active:scale-[0.98] ${
              out ? "border-2 border-dashed border-line2 bg-transparent" : n ? "bg-white ring-[3px] ring-brand" : "bg-white shadow-[var(--shadow-card)]"
            }`}
          >
            <span className={`text-lg leading-[1.8] font-semibold [overflow-wrap:anywhere] ${out ? "text-faint" : ""}`}>{i.name}</span>
            <span className="flex flex-wrap items-center justify-between gap-1">
              {out ? (
                <span className="flex items-center gap-1 font-semibold whitespace-nowrap text-mut">
                  <Icon name="ban" size={17} />
                  ကုန်ပြီ
                </span>
              ) : (
                <span className="text-mut">
                  <span className="num">{kyat(i.price)}</span>
                  {i.pieces > 0 && <span className="text-[15px]"> · {i.pieces} ခု</span>}
                </span>
              )}
              {!out && i.slow > 0 && <SlowTag min={i.slow} />}
              {someOut && <span className="text-[15px] whitespace-nowrap text-mut">တချို့ကုန်</span>}
              {/* down here and not in the corner, so a name doesn't rewrap under someone's finger */}
              {n > 0 ? (
                <span key={n} className="anim-pop num digits flex min-h-9 min-w-9 items-center justify-center rounded bg-brand px-2 text-lg leading-none font-bold text-white">
                  {n}
                </span>
              ) : (
                !out && !someOut && i.groups.length > 0 && <Icon name="list" size={18} className="text-faint" />
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function SlowTag({ min }: { min: number }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-sm border border-ink bg-white px-1.5 text-[15px] leading-[1.8] font-semibold whitespace-nowrap text-ink">
      <Icon name="clock" size={15} />
      {min} မိနစ် ကြာမယ်
    </span>
  );
}
