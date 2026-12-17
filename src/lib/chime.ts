"use client";

import { useSyncExternalStore } from "react";

// tablets only allow sound after someone has touched the screen once,
// so the context gets made on a tap and reused after that
let ctx: AudioContext | null = null;
let working = false;
let lastTime = -1;
let movedAt = 0;
let poll: ReturnType<typeof setInterval> | undefined;
const listeners = new Set<() => void>();

function setWorking(v: boolean) {
  if (v === working) return;
  working = v;
  listeners.forEach((l) => l());
}

// running on paper isn't enough: a context that was suspended by the os or got stuck says running and makes no sound.
// the clock has to be moving too. one tap checks several times within a few ms, so go by time and not by how often it looked
function check() {
  const now = performance.now();
  if (!ctx || ctx.state !== "running") {
    movedAt = now;
    return setWorking(false);
  }
  // a hidden page may have its clock frozen on purpose, don't call that stuck
  if (ctx.currentTime !== lastTime || document.visibilityState !== "visible") movedAt = now;
  lastTime = ctx.currentTime;
  if (now - movedAt > 5000) {
    void ctx.close();
    ctx = null;
    return setWorking(false);
  }
  setWorking(true);
}

export function unlockSound() {
  if (!ctx) {
    ctx = new AudioContext();
    ctx.onstatechange = check;
    movedAt = performance.now();
  }
  if (ctx.state !== "running") ctx.resume().then(check, check);
  check();
}

function subscribe(l: () => void) {
  listeners.add(l);
  if (listeners.size === 1) {
    poll = setInterval(check, 3000);
    document.addEventListener("visibilitychange", wake);
  }
  return () => {
    listeners.delete(l);
    if (listeners.size === 0) {
      clearInterval(poll);
      document.removeEventListener("visibilitychange", wake);
    }
  };
}

// coming back from a sleeping screen the context is usually suspended. chrome lets it resume if the page was tapped before
function wake() {
  if (document.visibilityState !== "visible" || !ctx) return;
  movedAt = performance.now();
  ctx.resume().then(check, check);
}

// true while a chime would really be heard
export function useSoundOn() {
  return useSyncExternalStore(subscribe, () => working, () => false);
}

export type Sound = "new" | "alert" | "ready" | "ok" | "sent" | "nudge";

// each sound is a few short notes: [frequency, start offset in seconds]
const tunes: Record<Sound, [number, number][]> = {
  new: [[784, 0], [1175, 0.2], [784, 0.7], [1175, 0.9]],
  nudge: [[784, 0], [1175, 0.2]],
  ready: [[784, 0], [988, 0.12], [1319, 0.24]],
  ok: [[1047, 0], [1568, 0.09]],
  sent: [[660, 0], [990, 0.07]],
  // low and rough on purpose, nothing like the bright new order ding
  alert: [[330, 0], [220, 0.28], [330, 0.56], [220, 0.84]],
};

const level: Record<Sound, number> = { new: 0.9, nudge: 0.35, ready: 0.4, ok: 0.22, sent: 0.22, alert: 0.45 };

function play(c: AudioContext, kind: Sound) {
  const long = kind === "new" || kind === "nudge" || kind === "alert";
  const len = kind === "alert" ? 0.26 : long ? 0.4 : 0.18;
  for (const [f, at] of tunes[kind]) {
    const o = c.createOscillator();
    const g = c.createGain();
    const t = c.currentTime + at;
    o.type = kind === "alert" ? "square" : long ? "triangle" : "sine";
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level[kind], t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + len + 0.02);
  }
}

export function chime(kind: Sound = "new") {
  // chrome refuses to buzz before the first touch and grumbles about it in the console
  if ((kind === "ready" || kind === "alert") && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(kind === "ready" ? [120, 80, 120] : 300);
  const c = ctx;
  if (!c) return;
  if (c.state === "running") return play(c, kind);
  // asleep: try to wake it for this one
  c.resume().then(() => {
    if (c.state === "running") play(c, kind);
    check();
  }, check);
}
