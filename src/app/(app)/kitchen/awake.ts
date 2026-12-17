"use client";

import { useEffect } from "react";

// keeps the tablet from dimming and locking while the kitchen screen is open.
// navigator.wakeLock only exists on https and the shop runs on plain http, so there the fallback is a
// playing video (a canvas stream, no file to ship) that android chrome treats as someone watching a film
export function useAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let video: HTMLVideoElement | null = null;
    let paint: ReturnType<typeof setInterval> | undefined;
    let gone = false;

    const startVideo = () => {
      if (video) return;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 32;
      const g = canvas.getContext("2d");
      if (!g) return;
      const v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.setAttribute("aria-hidden", "true");
      v.style.cssText = "position:fixed;right:0;bottom:0;width:32px;height:32px;opacity:0.02;pointer-events:none;z-index:-1";
      v.srcObject = canvas.captureStream(4);
      document.body.append(v);
      // a stream only sends a frame when the canvas changes
      let on = false;
      paint = setInterval(() => {
        on = !on;
        g.fillStyle = on ? "#000" : "#020202";
        g.fillRect(0, 0, 32, 32);
      }, 1000);
      video = v;
      play();
    };

    // muted video may start by itself, if not the next touch will do it
    const play = () => {
      void video?.play().catch(() => window.addEventListener("pointerup", play, { once: true }));
    };

    const takeLock = async () => {
      if (!("wakeLock" in navigator)) return startVideo();
      if (lock && !lock.released) return;
      try {
        lock = await navigator.wakeLock.request("screen");
        if (gone) void lock.release();
      } catch {
        // battery saver and the like refuse it, the video still works
        startVideo();
      }
    };

    // both the lock and a video are let go by the browser when the page is hidden
    const back = () => {
      if (document.visibilityState !== "visible") return;
      void takeLock();
      if (video?.paused) play();
    };

    void takeLock();
    document.addEventListener("visibilitychange", back);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", back);
      clearInterval(paint);
      void lock?.release();
      video?.remove();
    };
  }, []);
}
