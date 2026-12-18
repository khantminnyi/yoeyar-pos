"use client";

import { useEffect } from "react";

// browsers only allow this on localhost or https. on the shop tablets that means
// the one chrome flag in docs/shop-setup.md, otherwise it quietly does nothing
export function OfflinePage() {
  useEffect(() => {
    if ("serviceWorker" in navigator && window.isSecureContext) {
      navigator.serviceWorker.register("/sw.js").catch((e) => console.warn("offline page not installed", e));
    }
  }, []);
  return null;
}
