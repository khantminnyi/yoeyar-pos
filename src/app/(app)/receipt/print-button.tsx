"use client";

import { useEffect } from "react";
import { Icon } from "@/components/icons";

export function PrintButton({ paperMm }: { paperMm: number }) {
  // css has no "as long as it needs" for a roll, "80mm auto" is thrown out and the bill lands on a letter page
  useEffect(() => {
    const style = document.head.appendChild(document.createElement("style"));
    const fit = () => {
      const paper = document.querySelector(".paper");
      if (!paper) return;
      const mm = Math.ceil((paper.getBoundingClientRect().height * 25.4) / 96) + 2;
      // never shorter than it is wide, some printers turn that sideways
      style.textContent = `@page { size: ${paperMm}mm ${Math.max(mm, paperMm)}mm; }`;
    };
    window.addEventListener("beforeprint", fit);
    return () => {
      window.removeEventListener("beforeprint", fit);
      style.remove();
    };
  }, [paperMm]);

  return (
    <button
      onClick={() => window.print()}
      className="flex min-h-14 items-center justify-center gap-2.5 rounded bg-brand px-8 text-xl font-bold whitespace-nowrap text-white transition-transform active:scale-[0.98]"
    >
      <Icon name="receipt" size={24} />
      ဘီလ် ထုတ်မယ်
    </button>
  );
}
