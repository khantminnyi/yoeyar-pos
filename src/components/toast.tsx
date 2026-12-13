"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { chime, unlockSound, type Sound } from "@/lib/chime";
import { isOffline } from "@/lib/live";
import { Icon, type IconName } from "./icons";

type Toast = { id: number; text: string; kind: "ok" | "info" | "alert"; icon: IconName };
type Ask = { title: string; body?: React.ReactNode; ok: string; danger?: boolean; icon?: IconName };

const Ctx = createContext<{
  toast: (text: string, opts?: { kind?: Toast["kind"]; icon?: IconName; sound?: Sound | null }) => void;
  confirm: (a: Ask) => Promise<boolean>;
} | null>(null);

export function Feedback({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [ask, setAsk] = useState<(Ask & { done: (yes: boolean) => void }) | null>(null);
  const next = useRef(0);

  // sound needs one touch first, any touch will do
  useEffect(() => {
    const on = () => unlockSound();
    window.addEventListener("pointerdown", on);
    return () => window.removeEventListener("pointerdown", on);
  }, []);

  const toast = useCallback<NonNullable<React.ContextType<typeof Ctx>>["toast"]>((text, opts = {}) => {
    const kind = opts.kind ?? "ok";
    const id = ++next.current;
    const sound = opts.sound === undefined ? (kind === "alert" ? "alert" : "ok") : opts.sound;
    if (sound) chime(sound);
    setToasts((t) => [...t.slice(-2), { id, text, kind, icon: opts.icon ?? (kind === "alert" ? "alert" : kind === "ok" ? "checkCircle" : "bell") }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "alert" ? 5000 : 2800);
  }, []);

  // going to another screen while cut off would land on chrome's error page, so stay put and say why
  useEffect(() => {
    const on = (e: MouseEvent) => {
      if (!isOffline() || !(e.target as Element).closest?.("a[href]")) return;
      e.preventDefault();
      e.stopPropagation();
      toast("လိုင်းပြတ်နေလို့ မသွားရသေးဘူး", { kind: "alert" });
    };
    document.addEventListener("click", on, true);
    return () => document.removeEventListener("click", on, true);
  }, [toast]);

  const confirm = useCallback((a: Ask) => new Promise<boolean>((done) => setAsk({ ...a, done })), []);
  const answer = (yes: boolean) => {
    ask?.done(yes);
    setAsk(null);
  };

  return (
    <Ctx.Provider value={{ toast, confirm }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="anim-drop pointer-events-auto flex max-w-[90vw] items-center gap-2.5 rounded bg-alert px-5 py-3 text-lg font-semibold text-white shadow-[var(--shadow-pop)]"
          >
            <Icon name={t.icon} size={24} className={t.kind === "ok" ? "text-[#7fe0b3]" : t.kind === "alert" ? "text-[#ffb27a]" : "text-white"} />
            {t.text}
          </div>
        ))}
      </div>
      {ask && (
        <div className="anim-fade fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => answer(false)}>
          <div className="anim-pop w-[480px] max-w-full rounded bg-white p-6 shadow-[var(--shadow-pop)]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start gap-3">
              {ask.icon && <Icon name={ask.icon} size={30} className={ask.danger ? "text-cancel" : "text-brand-dark"} />}
              <h2 className="text-xl leading-[1.7] font-bold">{ask.title}</h2>
            </div>
            {ask.body && <div className="mt-2 text-mut">{ask.body}</div>}
            <div className="mt-6 grid grid-cols-2 gap-3">
              <button onClick={() => answer(false)} className="h-14 rounded border border-line2 text-lg font-semibold whitespace-nowrap">
                မလုပ်တော့ဘူး
              </button>
              <button
                onClick={() => answer(true)}
                className={`h-14 rounded text-lg font-bold whitespace-nowrap text-white ${ask.danger ? "bg-cancel" : "bg-brand"}`}
              >
                {ask.ok}
              </button>
            </div>
          </div>
        </div>
      )}
    </Ctx.Provider>
  );
}

export function useFeedback() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useFeedback outside Feedback");
  return c;
}
