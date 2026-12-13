"use client";

// tablets only allow sound after someone has touched the screen once,
// so the context gets made on the first tap and reused after that
let ctx: AudioContext | null = null;

export function unlockSound() {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
}

export type Sound = "new" | "alert" | "ready" | "ok" | "sent";

// each sound is a few short notes: [frequency, start offset in seconds]
const tunes: Record<Sound, [number, number][]> = {
  new: [[880, 0], [1320, 0.16]],
  ready: [[784, 0], [988, 0.12], [1319, 0.24]],
  ok: [[1047, 0], [1568, 0.09]],
  sent: [[660, 0], [990, 0.07]],
  alert: [[660, 0], [440, 0.16], [660, 0.32]],
};

export function chime(kind: Sound = "new") {
  if (kind === "ready" || kind === "alert") navigator.vibrate?.(kind === "ready" ? [120, 80, 120] : 300);
  if (!ctx || ctx.state !== "running") return;
  const loud = kind === "ok" || kind === "sent" ? 0.22 : 0.4;
  for (const [f, at] of tunes[kind]) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const t = ctx.currentTime + at;
    o.type = kind === "alert" ? "square" : "sine";
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(kind === "alert" ? loud / 3 : loud, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.2);
  }
}
