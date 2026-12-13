"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

// shared across the page so links can refuse to go anywhere while the server is out of reach
let cutOff = false;
export const isOffline = () => cutOff;

export class ActError extends Error {
  constructor(public code: string, public extra: unknown) {
    super(code);
  }
}

export async function act<T = Record<string, unknown>>(body: Record<string, unknown>, url = "/api/act"): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.status === 401) {
    toLogin();
    throw new ActError("login", null);
  }
  const json = await res.json();
  if (!res.ok) throw new ActError(json.error ?? "failed", json.extra);
  return json as T;
}

// one stream per page. the server sends the current version as soon as we
// connect and again after every change, and each message means "refetch"
export function useLive<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [online, setOnline] = useState(true);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    if (!url) return;
    let alive = true;
    // two refetches can come back out of order, only the newest one counts
    let asked = 0;
    const load = async () => {
      const n = ++asked;
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (!alive || n !== asked) return;
        if (res.status === 401) return toLogin();
        if (res.status === 404) return setGone(true);
        const json = (await res.json()) as T;
        if (!alive || n !== asked) return;
        setData(json);
        setOnline(true);
        cutOff = false;
      } catch {
        cutOff = true;
        if (alive) setOnline(false);
      }
    };
    const es = new EventSource("/api/live");
    es.onmessage = () => void load();
    // EventSource reconnects by itself, we only show that we're cut off
    es.onerror = () => {
      cutOff = true;
      setOnline(false);
    };
    return () => {
      alive = false;
      es.close();
    };
  }, [url]);

  return { data, online, gone };
}

export function useNow(every = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}

// randomUUID only exists on https, and the tablets talk plain http to the laptop
export function newId() {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

export function toLogin() {
  window.location.assign("/login");
}

const noop = () => () => {};
// true only in the browser, so things like localStorage can be read during render
export function useClient() {
  return useSyncExternalStore(noop, () => true, () => false);
}
