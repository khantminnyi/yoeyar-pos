"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { chime, unlockSound, type Sound } from "@/lib/chime";
import { isOffline } from "@/lib/live";
import { Icon, type IconName } from "./icons";

type Action = { label: string; run: () => void };
type Toast = { id: number; text: string; kind: "ok" | "info" | "alert"; icon: IconName; action?: Action; tag?: string };
type Ask = { title: string; body?: React.ReactNode; ok: string; danger?: boolean; icon?: IconName };

const Ctx = createContext<{
  // a new one with the same tag takes the old one's place instead of piling up under it
  toast: (text: string, opts?: { kind?: Toast["kind"]; icon?: IconName; sound?: Sound | null; action?: Action; tag?: string }) => void;
  confirm: (a: Ask) => Promise<boolean>;
} | null>(null);

export function Feedback({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [ask, setAsk] = useState<(Ask & { done: (yes: boolean) => void }) | null>(null);
  const next = useRef(0);

  // sound needs one touch first, any touch will do. chrome doesn't count a touch's pointerdown as a gesture, the lift does
  useEffect(() => {
    const on = () => unlockSound();
    const types = ["pointerup", "touchend", "click", "keydown"];
    types.forEach((t) => window.addEventListener(t, on, true));
    return () => types.forEach((t) => window.removeEventListener(t, on, true));
  }, []);

  const toast = useCallback<NonNullable<React.ContextType<typeof Ctx>>["toast"]>((text, opts = {}) => {
    const kind = opts.kind ?? "ok";
    const id = ++next.current;
    const sound = opts.sound === undefined ? (kind === "alert" ? "alert" : "ok") : opts.sound;
    if (sound) chime(sound);
    const icon = opts.icon ?? (kind === "alert" ? "alert" : kind === "ok" ? "checkCircle" : "bell");
    setToasts((t) => {
      const all = [...t.filter((x) => !opts.tag || x.tag !== opts.tag), { id, text, kind, icon, action: opts.action, tag: opts.tag }];
      // three at most. an undo button is never pushed out early, so the oldest plain one goes.
      // the new one always stays, even if that makes four
      while (all.length > 3) {
        const i = all.findIndex((x) => !x.action);
        if (i === -1 || i === all.length - 1) break;
        all.splice(i, 1);
      }
      return all;
    });
    // give people time to reach the undo button, wet hands are slow
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), opts.action ? 8000 : kind === "alert" ? 5000 : 2800);
  }, []);

  // going to another screen while cut off would land on chrome's error page, so stay put and say why
  useEffect(() => {
    const on = (e: MouseEvent) => {
      if (!isOffline() || !(e.target as Element).closest?.("a[href]")) return;
      e.preventDefault();
      e.stopPropagation();
      toast("လိုင်းပြတ်နေလို့ ဖွင့်မရသေးဘူး", { kind: "alert" });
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
            <Icon name={t.icon} size={24} className="shrink-0 text-white" />
            <span className="min-w-0">{t.text}</span>
            {t.action && (
              <button
                onClick={() => {
                  t.action!.run();
                  setToasts((all) => all.filter((x) => x.id !== t.id));
                }}
                className="-my-1 ml-2 flex min-h-12 shrink-0 items-center gap-1.5 rounded bg-white/15 px-3.5 text-base font-bold whitespace-nowrap"
              >
                <Icon name="undo" size={18} />
                {t.action.label}
              </button>
            )}
            <button
              onClick={() => setToasts((all) => all.filter((x) => x.id !== t.id))}
              aria-label="ပိတ်မယ်"
              className="-my-1 -mr-3 flex h-12 w-12 shrink-0 items-center justify-center rounded text-white/80"
            >
              <Icon name="x" size={22} />
            </button>
          </div>
        ))}
      </div>
      {ask && (
        <div className="anim-fade fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => answer(false)}>
          <div className="anim-pop w-[480px] max-w-full rounded bg-white p-6 shadow-[var(--shadow-pop)]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start gap-3">
              {ask.icon && <Icon name={ask.icon} size={30} className={`shrink-0 ${ask.danger || ask.icon === "alert" ? "text-alert" : "text-brand-dark"}`} />}
              <h2 className="text-xl leading-[1.8] font-bold">{ask.title}</h2>
            </div>
            {ask.body && <div className="mt-2 text-mut">{ask.body}</div>}
            <div className="mt-6 grid grid-cols-2 gap-3">
              <button onClick={() => answer(false)} className="min-h-14 rounded border border-line2 text-lg font-semibold whitespace-nowrap">
                မလုပ်တော့ဘူး
              </button>
              <button
                onClick={() => answer(true)}
                className={`min-h-14 rounded text-lg font-bold whitespace-nowrap text-white ${ask.danger ? "bg-ink" : "bg-brand"}`}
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
