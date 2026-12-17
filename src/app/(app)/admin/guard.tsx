"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef } from "react";
import { useFeedback } from "@/components/toast";

// false from a step means it has nothing to close, let the back button leave the page
type Step = () => unknown;
type Guard = { set: (dirty: boolean) => void; dirty: () => boolean; leave: () => Promise<boolean>; hold: (s: Step) => () => void };
const Ctx = createContext<Guard | null>(null);

export function useDiscard() {
  const { confirm } = useFeedback();
  return useCallback(
    () => confirm({ title: "မသိမ်းရသေးတာ ရှိတယ်", body: "ထွက်လိုက်ရင် ရိုက်ထားတာတွေ ပျက်သွားမယ်", ok: "ထွက်မယ်", danger: true, icon: "alert" }),
    [confirm],
  );
}

// one unsaved form at a time. the form says when it is dirty, anything that
// would throw it away (another item, tab, page) asks first through leave()
export function GuardProvider({ children }: { children: React.ReactNode }) {
  const discard = useDiscard();
  const dirty = useRef(false);
  const steps = useRef<Step[]>([]);
  const spare = useRef(false);

  const guard = useMemo<Guard>(
    () => ({
      set: (v) => {
        dirty.current = v;
      },
      dirty: () => dirty.current,
      leave: async () => {
        if (!dirty.current) return true;
        if (!(await discard())) return false;
        dirty.current = false;
        return true;
      },
      hold: (s) => {
        steps.current.push(s);
        addSpare(spare);
        return () => {
          steps.current = steps.current.filter((x) => x !== s);
        };
      },
    }),
    [discard],
  );

  useEffect(() => {
    const on = (e: BeforeUnloadEvent) => {
      if (dirty.current) e.preventDefault();
    };
    // the phone's back button eats the spare entry and closes one thing, instead of dropping out with a half typed item
    const back = () => {
      if (!spare.current) return;
      spare.current = false;
      const step = steps.current.at(-1);
      if (!step || step() === false) history.back();
      else addSpare(spare);
    };
    window.addEventListener("beforeunload", on);
    window.addEventListener("popstate", back);
    return () => {
      window.removeEventListener("beforeunload", on);
      window.removeEventListener("popstate", back);
    };
  }, []);

  return <Ctx.Provider value={guard}>{children}</Ctx.Provider>;
}

function addSpare(spare: React.RefObject<boolean>) {
  if (spare.current) return;
  spare.current = true;
  history.pushState(null, "", location.href);
}

// while on, the back button runs this instead of leaving
export function useBack(on: boolean, run: Step) {
  const { hold } = useGuard();
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => (on ? hold(() => latest.current()) : undefined), [on, hold]);
}

export function useGuard() {
  const g = useContext(Ctx);
  if (!g) throw new Error("useGuard outside GuardProvider");
  return g;
}
