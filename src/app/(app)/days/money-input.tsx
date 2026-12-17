"use client";

import { useLayoutEffect, useRef } from "react";
import { kyat } from "@/lib/my";

// commas while typing, 450,000 and 45,000 look the same to a tired eye without them
export function MoneyInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const box = useRef<HTMLInputElement>(null);
  // digits right of the cursor, so fixing a number in the middle doesn't throw the cursor to the end
  const after = useRef<number | null>(null);
  const shown = value === "" ? "" : kyat(Number(value));

  useLayoutEffect(() => {
    if (after.current === null || !box.current) return;
    let at = shown.length;
    for (let left = after.current; at > 0 && left > 0; at--) if (shown[at - 1] !== ",") left--;
    box.current.setSelectionRange(at, at);
    after.current = null;
  });

  return (
    <input
      ref={box}
      inputMode="numeric"
      value={shown}
      aria-label={label}
      onChange={(e) => {
        const el = e.target;
        after.current = el.value.slice(el.selectionStart ?? el.value.length).replace(/\D/g, "").length;
        onChange(el.value.replace(/\D/g, "").slice(0, 9));
      }}
      className="num min-h-12 w-full rounded border border-line2 bg-white px-3 text-xl font-bold"
    />
  );
}
