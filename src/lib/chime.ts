"use client";

// tablets only allow sound after someone has touched the screen once,
// so the context gets made on the first tap and reused after that
let ctx: AudioContext | null = null;

export function unlockSound() {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
}

export function chime(kind: "new" | "alert" = "new") {
  if (!ctx || ctx.state !== "running") return;
  const notes = kind === "new" ? [880, 1320] : [660, 440, 660];
  notes.forEach((f, i) => {
    const o = ctx!.createOscillator();
    const g = ctx!.createGain();
    const t = ctx!.currentTime + i * 0.16;
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.4, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    o.connect(g).connect(ctx!.destination);
    o.start(t);
    o.stop(t + 0.16);
  });
}
