import { useEffect, useRef, useState, type RefObject } from "react";

const QUIET_MS = 900;
const LONGEST_MS = 3000;

// while someone is tapping their way down the list, hold the new one back for a moment.
// otherwise a finished row disappears and the next one slides under a finger that is already on its way down
export function useCalm<T>(live: T | null, touchedAt: RefObject<number>) {
  const [shown, setShown] = useState(live);
  const heldSince = useRef(0);
  useEffect(() => {
    if (live === shown) return;
    heldSince.current ||= Date.now();
    let t: ReturnType<typeof setTimeout>;
    const show = () => {
      const now = Date.now();
      const wait = Math.min(touchedAt.current + QUIET_MS, heldSince.current + LONGEST_MS) - now;
      if (wait > 0) {
        t = setTimeout(show, wait);
        return;
      }
      heldSince.current = 0;
      setShown(live);
    };
    t = setTimeout(show, 0);
    return () => clearTimeout(t);
  }, [live, shown, touchedAt]);
  return shown ?? live;
}
