"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

// shared across the page so links can refuse to go anywhere while the server is out of reach
let cutOff = false;
export const isOffline = () => cutOff;

// server time minus tablet time. the Date header is only to the second, so it only moves on a 2s+ change
let skew = 0;
function learnClock(res: Response) {
  const d = Date.parse(res.headers.get("date") ?? "");
  if (Number.isNaN(d)) return;
  const diff = d - Date.now();
  if (Math.abs(diff - skew) <= 2000) return;
  skew = Math.abs(diff) > 2000 ? diff : 0;
}

export class ActError extends Error {
  constructor(public code: string, public extra: unknown) {
    super(code);
  }
}

// when the reply gets lost nobody knows if it went through, and people just tap again. the same
// request then goes out with the same key and the server gives back the first answer (once.ts).
// only a quick second tap counts, later on it can be a new order for the same thing.
// only for actions that would double up, the rest are fine to run twice
const unsure = new Map<string, { key: string; at: number }>();
const keyed = new Set(["takeOff", "takeaway", "split", "askCancel", "askChange", "addMove", "ready", "bulk", "stockItem", "buy", "use", "cost"]);

function tryKey(request: string) {
  const had = unsure.get(request);
  if (had && Date.now() - had.at < 30_000) return had.key;
  const key = Math.random().toString(36).slice(2) + Date.now().toString(36);
  unsure.set(request, { key, at: Date.now() });
  return key;
}

export async function act<T = Record<string, unknown>>(body: Record<string, unknown>, url = "/api/act"): Promise<T> {
  // on half-dead wifi a fetch can hang for minutes. the abort rejects like any network failure
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  const text = JSON.stringify(body);
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (keyed.has(String(body.type))) headers["x-try"] = tryKey(url + text);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: text,
      signal: ctrl.signal,
    });
    learnClock(res);
    if (res.status === 401) {
      toLogin();
      throw new ActError("login", null);
    }
    const json = await res.json();
    unsure.delete(url + text);
    if (!res.ok) throw new ActError(json.error ?? "failed", json.extra);
    return json as T;
  } finally {
    clearTimeout(timer);
  }
}

// chrome allows 6 connections per host over http, so every useLive on the page
// shares one stream and it closes when the last one leaves
type Listener = { message: () => void; error: () => void; restart: () => void };
const listeners = new Set<Listener>();
let source: EventSource | null = null;
let streamOk = true;
let lastSeen = 0;
let reopenAt = 0;
let reopenTimer: ReturnType<typeof setTimeout> | undefined;
let watchdog: ReturnType<typeof setInterval> | undefined;

// the server sends a beat every 5s. two missed and the stream is treated as dead even if the socket looks open
const DEAD_AFTER = 12_000;
// a new stream that hasn't even connected by then went into a dead socket, try another
const CONNECT_WITHIN = 8000;
// chrome waits minutes on a request the wifi swallowed. six of those and nothing else gets out,
// the stream included, until the server restarts. so every refetch gives up by itself
const LOAD_WITHIN = 7000;

function heard() {
  lastSeen = Date.now();
  reopenAt = 0;
  streamOk = true;
}

function lost() {
  streamOk = false;
  cutOff = true;
  listeners.forEach((x) => x.error());
}

function openStream() {
  clearTimeout(reopenTimer);
  source?.close();
  const es = new EventSource("/api/live");
  lastSeen = Date.now();
  es.onopen = heard;
  es.onmessage = () => {
    heard();
    listeners.forEach((x) => x.message());
  };
  es.addEventListener("beat", heard);
  es.onerror = () => {
    lost();
    // the browser retries a dropped stream by itself, but gives up for good on a non-200 answer
    if (es.readyState === EventSource.CLOSED) reopenLater();
  };
  source = es;
}

function reopenLater() {
  clearTimeout(reopenTimer);
  reopenAt = Math.min(reopenAt ? reopenAt * 2 : 1000, 5000);
  reopenTimer = setTimeout(openStream, reopenAt);
}

function wake() {
  if (document.visibilityState === "hidden" || listeners.size === 0) return;
  // coming back from sleep or wifi, don't wait for the next event or backoff
  if (!source || source.readyState !== EventSource.OPEN || Date.now() - lastSeen > DEAD_AFTER) openStream();
  listeners.forEach((x) => x.restart());
}

// the wifi came back, so whatever was open before it left is probably dead even if it looks fine
function backOnline() {
  if (listeners.size === 0) return;
  openStream();
  listeners.forEach((x) => x.restart());
}

function start() {
  openStream();
  watchdog = setInterval(() => {
    const connecting = source?.readyState === EventSource.CONNECTING;
    if (Date.now() - lastSeen <= (connecting ? CONNECT_WITHIN : DEAD_AFTER)) return;
    lost();
    openStream();
  }, 3000);
  document.addEventListener("visibilitychange", wake);
  window.addEventListener("online", backOnline);
  window.addEventListener("pageshow", wake);
}

function stop() {
  clearTimeout(reopenTimer);
  clearInterval(watchdog);
  document.removeEventListener("visibilitychange", wake);
  window.removeEventListener("online", backOnline);
  window.removeEventListener("pageshow", wake);
  source?.close();
  source = null;
}

// a new stream announces the version on connect, but one that is already open won't, so joiners load themselves
function subscribe(l: Listener) {
  listeners.add(l);
  if (source) l.message();
  else start();
  return () => {
    listeners.delete(l);
    if (listeners.size === 0) stop();
  };
}

// the server sends the current version as soon as we
// connect and again after every change, and each message means "refetch"
export function useLive<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [online, setOnline] = useState(true);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    if (!url) return;
    // one refetch at a time. changes that come in meanwhile are covered by one more after it,
    // or on slow wifi a rush keeps throwing away answers and the screen never moves
    let busy: AbortController | null = null;
    let again = false;
    let fails = 0;
    let shown = "";
    let retry: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      clearTimeout(retry);
      if (busy) {
        again = true;
        return;
      }
      const ctrl = new AbortController();
      busy = ctrl;
      again = false;
      const timer = setTimeout(() => ctrl.abort(), LOAD_WITHIN);
      try {
        const res = await fetch(url, { cache: "no-cache", signal: ctrl.signal });
        if (busy !== ctrl) return;
        learnClock(res);
        if (res.status === 401) return toLogin();
        if (res.status === 404) return setGone(true);
        // an error answer isn't data. keep showing the last good one and ask again
        if (!res.ok) throw new Error(`${url} ${res.status}`);
        const text = await res.text();
        if (busy !== ctrl) return;
        fails = 0;
        // most changes are about some other table, no need to redraw the whole screen for those
        if (text !== shown) setData(JSON.parse(text) as T);
        shown = text;
        // a stream that went quiet counts as offline too, the next message from it loads again
        setOnline(streamOk);
        cutOff = !streamOk;
      } catch {
        if (busy !== ctrl) return;
        cutOff = true;
        setOnline(false);
        // nothing else will wake us up if the stream stayed open, so ask again ourselves
        retry = setTimeout(() => void load(), Math.min(1000 * 2 ** fails++, 5000));
      } finally {
        clearTimeout(timer);
        if (busy === ctrl) {
          busy = null;
          if (again) void load();
        }
      }
    };
    const drop = () => {
      const old = busy;
      busy = null;
      old?.abort();
    };
    const unsubscribe = subscribe({
      message: () => void load(),
      error: () => setOnline(false),
      restart: () => {
        drop();
        void load();
      },
    });
    return () => {
      drop();
      clearTimeout(retry);
      unsubscribe();
    };
  }, [url]);

  return { data, online, gone };
}

export function useNow(every = 1000) {
  const [now, setNow] = useState(() => Date.now() + skew);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + skew), every);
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
