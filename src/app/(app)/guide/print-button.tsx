"use client";

import { Icon } from "@/components/icons";

export function PrintButton() {
  return (
    <button
      onClick={() => window.print()}
      className="flex min-h-12 items-center justify-center gap-2 rounded bg-brand px-5 text-lg font-bold whitespace-nowrap text-white transition-transform active:scale-[0.98]"
    >
      <Icon name="list" size={22} />
      စာရွက် ထုတ်မယ်
    </button>
  );
}
