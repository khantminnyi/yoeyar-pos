"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Icon } from "@/components/icons";
import type { EditGroup } from "@/lib/admin";
import { box, btn, digits, FieldError, focusField, onEnter, pick, wrong } from "./shared";

export type FieldErr = { field: string | null; text: string };

export function GroupCard({
  g,
  gi,
  err,
  onChange,
  onCopyTo,
}: {
  g: EditGroup;
  gi: number;
  err: FieldErr | null;
  onChange: (g: EditGroup | null) => void;
  onCopyTo: () => void;
}) {
  const setOpt = (oi: number, p: Partial<EditGroup["options"][number]> | null) =>
    onChange({
      ...g,
      options: p ? g.options.map((o, i) => (i === oi ? { ...o, ...p } : o)) : g.options.filter((_, i) => i !== oi),
    });
  // in a pick-one group, ticking one default clears the others
  const setDefault = (oi: number) =>
    onChange({
      ...g,
      options: g.options.map((o, i) => (i === oi ? { ...o, isDefault: !o.isDefault } : g.multi ? o : { ...o, isDefault: false })),
    });
  // two usual choices make no sense once it is pick one, keep the first
  const flipMulti = () => {
    const first = g.options.findIndex((o) => o.isDefault);
    onChange({ ...g, multi: !g.multi, options: g.multi ? g.options.map((o, i) => ({ ...o, isDefault: i === first })) : g.options });
  };

  const root = useRef<HTMLDivElement>(null);
  const toOption = (oi: number, nth = 0) => focusField(root.current, `option:${gi}:${oi}`, nth);
  function addOption() {
    // flush so the new box exists and the phone keyboard stays up
    flushSync(() => onChange({ ...g, options: [...g.options, { name: "", price: 0, isDefault: false }] }));
    toOption(g.options.length);
  }
  function afterPrice(oi: number, from: HTMLElement) {
    if (oi < g.options.length - 1) toOption(oi + 1);
    else if (g.options[oi].name.trim()) addOption();
    else from.blur();
  }

  const groupErr = err?.field === `group:${gi}` ? err.text : null;

  return (
    <div ref={root} className="rounded border border-line bg-white">
      <div data-field={`group:${gi}`} className="border-b border-line p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={g.name}
            enterKeyHint="next"
            onKeyDown={(e) => onEnter(e, () => toOption(0))}
            onChange={(e) => onChange({ ...g, name: e.target.value })}
            placeholder="ဥပမာ အချိုအဆိမ့်"
            className={`${box} min-w-0 flex-1 basis-48 sm:basis-28 ${groupErr ? wrong : ""}`}
          />
          <button onClick={() => onChange(null)} className={`${btn} w-12 px-0 !border-ink sm:order-last`} aria-label="အုပ်စု ဖယ်မယ်">
            <Icon name="trash" size={16} />
          </button>
          <button onClick={flipMulti} className={btn}>
            <Icon name={g.multi ? "checks" : "check"} size={16} />
            {g.multi ? "ကြိုက်သလောက် ရွေးလို့ရ" : "တစ်ခုပဲ ရွေးရ"}
          </button>
          <button onClick={onCopyTo} className={btn}>
            <Icon name="layers" size={16} />
            တခြားအမယ်တွေဆီ ကူးမယ်
          </button>
        </div>
        <FieldError text={groupErr} />
      </div>
      <div className="space-y-2 p-2.5">
        {g.options.map((o, oi) => {
          const optErr = err?.field === `option:${gi}:${oi}` ? err.text : null;
          return (
            <div key={o.id ?? `new${oi}`} data-field={`option:${gi}:${oi}`}>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={o.name}
                  enterKeyHint="next"
                  onChange={(e) => setOpt(oi, { name: e.target.value })}
                  onKeyDown={(e) => onEnter(e, () => toOption(oi, 1))}
                  placeholder="ရွေးစရာ"
                  className={`${box} min-w-0 flex-1 basis-40 ${optErr ? wrong : ""}`}
                />
                <AddonPrice price={o.price} bad={!!optErr} onChange={(price) => setOpt(oi, { price })} onEnterKey={(el) => afterPrice(oi, el)} />
                <button onClick={() => setDefault(oi)} className={`${btn} ${o.isDefault ? pick(true) : "text-mut"}`}>
                  {o.isDefault ? <Icon name="check" size={16} /> : null}
                  ပုံမှန်
                </button>
                <button
                  disabled={g.options.length === 1}
                  onClick={() => setOpt(oi, null)}
                  className="ml-auto flex h-12 w-12 items-center justify-center text-mut disabled:opacity-25 sm:ml-0"
                  aria-label="ဖယ်မယ်"
                >
                  <Icon name="x" size={18} />
                </button>
              </div>
              <FieldError text={optErr} />
            </div>
          );
        })}
        <button onClick={addOption} className={btn}>
          <Icon name="plus" size={16} />
          ရွေးစရာ ထည့်မယ်
        </button>
      </div>
    </div>
  );
}

// some number keyboards have no minus key, so the sign is a button. typing one works too
export function AddonPrice({ price, bad, onChange, onEnterKey }: { price: number; bad: boolean; onChange: (n: number) => void; onEnterKey: (el: HTMLElement) => void }) {
  const [less, setLess] = useState(price < 0);
  const minus = price ? price < 0 : less;
  const set = (n: number, neg: boolean) => {
    setLess(neg);
    onChange(n && neg ? -n : n);
  };
  return (
    <span className="flex">
      <button
        type="button"
        onClick={() => set(Math.abs(price), !minus)}
        aria-label={minus ? "ဈေးလျှော့" : "ဈေးပေါင်း"}
        className={`flex h-12 w-11 items-center justify-center rounded-l border border-r-0 border-line2 ${minus ? "bg-ink text-white" : "bg-white"}`}
      >
        <Icon name={minus ? "minus" : "plus"} size={18} />
      </button>
      <input
        value={Math.abs(price) || ""}
        inputMode="numeric"
        placeholder={minus ? "လျှော့ဈေး" : "အပိုဈေး"}
        aria-label={minus ? "လျှော့ဈေး" : "အပိုဈေး"}
        enterKeyHint="next"
        onFocus={(e) => e.target.select()}
        onChange={(e) => set(Number(digits(e.target.value)), /[-−]/.test(e.target.value) || minus)}
        onKeyDown={(e) => onEnter(e, () => onEnterKey(e.currentTarget))}
        className={`${box} num w-24 rounded-l-none ${bad ? wrong : ""}`}
      />
    </span>
  );
}
