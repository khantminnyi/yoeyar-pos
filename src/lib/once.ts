// the tablet sends the same key again when it never heard back. whatever the first try
// answered is the answer, the work isn't done twice
const g = globalThis as unknown as { shopOnce?: Map<string, { at: number; out: unknown }> };
const seen = (g.shopOnce ??= new Map());

export function once<T>(key: string | null, who: number, work: () => T, now = Date.now()): T {
  if (!key || key.length > 60) return work();
  for (const [k, v] of seen) {
    if (now - v.at < 60_000) break;
    seen.delete(k);
  }
  const k = `${who}:${key}`;
  const had = seen.get(k);
  if (had) return had.out as T;
  const out = work();
  seen.set(k, { at: now, out });
  return out;
}
