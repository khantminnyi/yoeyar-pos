import { EventEmitter } from "node:events";

// every write bumps the version and pings open screens. screens then refetch
// what they show, which keeps this dumb and hard to get out of sync.
const g = globalThis as unknown as { shopBus?: { em: EventEmitter; version: number; quiet?: boolean } };
if (!g.shopBus) {
  const em = new EventEmitter();
  em.setMaxListeners(100);
  g.shopBus = { em, version: 0 };
}
const bus = g.shopBus;

// the first change goes out at once. more within a moment are sent as one, or a rush
// has every tablet refetching dozens of times a second
export function changed() {
  bus.version++;
  if (bus.quiet) return;
  const told = bus.version;
  bus.quiet = true;
  bus.em.emit("change", told);
  setTimeout(() => {
    bus.quiet = false;
    if (bus.version !== told) {
      bus.version--;
      changed();
    }
  }, 150).unref();
}

export function version() {
  return bus.version;
}

export function onChange(fn: (v: number) => void) {
  bus.em.on("change", fn);
  return () => {
    bus.em.off("change", fn);
  };
}
