"use client";

import { Icon } from "./icons";

export function Sheet({
  title,
  onClose,
  children,
  width = 560,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  width?: number;
}) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/35" onClick={onClose}>
      <div className="flex max-h-[90vh] flex-col rounded bg-white" style={{ width }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-line px-5 py-2.5">
          <h2 className="text-lg font-bold">{title}</h2>
          <button onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded border border-line2" aria-label="ပိတ်မယ်">
            <Icon name="x" />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}
