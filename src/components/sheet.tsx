"use client";

import { useEffect } from "react";
import { Icon } from "./icons";

// top stays put above the scrolling part (a search box), foot below it, high keeps the sheet clear of a keyboard
export function Sheet({
  title,
  onClose,
  children,
  width = 560,
  top,
  high,
  foot,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  width?: number;
  top?: React.ReactNode;
  high?: boolean;
  foot?: React.ReactNode;
}) {
  useEscape(onClose);
  return (
    <div className={`anim-fade fixed inset-0 z-40 flex justify-center bg-black/40 p-3 ${high ? "items-start" : "items-center"}`} onClick={onClose}>
      <div
        className="anim-pop flex max-h-[92dvh] max-w-full flex-col rounded bg-white shadow-[var(--shadow-pop)]"
        style={{ width }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-2.5">
          <h2 className="text-xl leading-[1.8] font-bold">{title}</h2>
          <button onClick={onClose} className="flex h-12 w-12 items-center justify-center rounded bg-canvas" aria-label="ပိတ်မယ်">
            <Icon name="x" size={24} />
          </button>
        </div>
        {top && <div className="border-b border-line px-5 py-3">{top}</div>}
        <div className="min-h-0 overflow-y-auto p-5">{children}</div>
        {foot && <div className="border-t border-line px-5 py-3">{foot}</div>}
      </div>
    </div>
  );
}

// a keyboard or a remote can close pop-ups too
export function useEscape(onClose: () => void) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [onClose]);
}
