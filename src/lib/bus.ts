import { EventEmitter } from "node:events";

// every write bumps the version and pings open screens. screens then refetch
// what they show, which keeps this dumb and hard to get out of sync.
const g = globalThis as unknown as { shopBus?: { em: EventEmitter; version: number } };
if (!g.shopBus) {
  const em = new EventEmitter();
  em.setMaxListeners(100);
  g.shopBus = { em, version: 0 };
}
const bus = g.shopBus;

export function changed() {
  bus.version++;
  bus.em.emit("change", bus.version);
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
