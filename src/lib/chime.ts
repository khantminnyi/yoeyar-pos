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

// each sound is a few notes: [frequency, start offset in seconds]. they have to be told apart from across
// a noisy shop: new is a doorbell, ready climbs, sent is one quick swoop, alert is low and rough
const tunes: Record<Sound, [number, number][]> = {
  new: [[1175, 0], [880, 0.3], [1175, 0.9], [880, 1.2], [1175, 1.8], [880, 2.1]],
  nudge: [[1175, 0], [880, 0.3]],
  ready: [[784, 0], [988, 0.15], [1319, 0.3], [784, 0.9], [988, 1.05], [1319, 1.2]],
  ok: [[1047, 0], [1568, 0.09]],
  sent: [[523, 0], [784, 0.12], [1047, 0.24]],
  alert: [[330, 0], [220, 0.3], [330, 0.6], [220, 0.9], [330, 1.2], [220, 1.5]],
};

const level: Record<Sound, number> = { new: 1, nudge: 0.7, ready: 1, ok: 0.35, sent: 0.6, alert: 0.8 };
const length: Record<Sound, number> = { new: 0.7, nudge: 0.7, ready: 0.55, ok: 0.2, sent: 0.3, alert: 0.28 };
const wave: Record<Sound, OscillatorType> = { new: "triangle", nudge: "triangle", ready: "triangle", ok: "sine", sent: "triangle", alert: "square" };

// tablet speakers are tiny. squeezing the peaks lets everything else go up without crackling
let out: { c: AudioContext; to: AudioNode } | null = null;
function speaker(c: AudioContext) {
  if (out?.c === c) return out.to;
  const squeeze = c.createDynamicsCompressor();
  squeeze.threshold.value = -20;
  squeeze.ratio.value = 12;
  squeeze.attack.value = 0.002;
  squeeze.connect(c.destination);
  out = { c, to: squeeze };
  return squeeze;
}

function play(c: AudioContext, kind: Sound) {
  const len = length[kind];
  // a second note an octave up carries further than the same one louder
  const notes = tunes[kind].flatMap(([f, at]) => (kind === "alert" ? [[f, at, 1]] : [[f, at, 1], [f * 2, at, 0.5]]));
  for (const [f, at, part] of notes) {
    const o = c.createOscillator();
    const g = c.createGain();
    const t = c.currentTime + at;
    o.type = wave[kind];
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level[kind] * part, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(speaker(c));
    o.start(t);
    o.stop(t + len + 0.02);
  }
}

export function chime(kind: Sound = "new") {
  // chrome refuses to buzz before the first touch and grumbles about it in the console
  if ((kind === "ready" || kind === "alert") && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(kind === "ready" ? [250, 100, 250, 100, 400] : 500);
  const c = ctx;
  if (!c) return;
  if (c.state === "running") return play(c, kind);
  // asleep: try to wake it for this one
  c.resume().then(() => {
    if (c.state === "running") play(c, kind);
    check();
  }, check);
}
