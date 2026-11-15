"use client";

import {
  createContext,
  createElement,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";

// The clock every countdown and greeting reads ("17h 12m to deadline",
// "Working late").
//
// The first render has to produce the same text on the server and in the
// browser, or React throws a hydration error and rebuilds the tree: if the
// minute ticked over between the two, "17h 13m" on the server met "17h 12m"
// in the browser and Home could stay on its skeleton. So while a page is
// hydrating, every clock reads one instant handed down by the server
// (OrgNowProvider in the app layout). The real clock takes over as soon as
// hydration is done.

const ServerNowContext = createContext<number | null>(null);

/** Wraps the signed-in app. `serverNow` is the server's clock at render. */
export function OrgNowProvider({
  serverNow,
  children,
}: {
  serverNow: number;
  children: ReactNode;
}) {
  return createElement(ServerNowContext.Provider, { value: serverNow }, children);
}

// One shared clock for the page. It moves at most every REFRESH_MS, so a
// render always reads the same instant twice in a row.
const TICK_MS = 60_000;
const REFRESH_MS = 20_000;
let current = Date.now();
const listeners = new Set<() => void>();
let timer: number | undefined;

function tick() {
  current = Date.now();
  for (const listener of listeners) listener();
}

function onVisible() {
  if (document.visibilityState === "visible") tick();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    timer = window.setInterval(tick, TICK_MS);
    document.addEventListener("visibilitychange", onVisible);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    }
  };
}

function getSnapshot() {
  const real = Date.now();
  if (real - current >= REFRESH_MS) current = real;
  return current;
}

/** Current instant, refreshed every minute and when the tab becomes visible. */
export function useOrgNow() {
  const serverNow = useContext(ServerNowContext);
  const ms = useSyncExternalStore(
    subscribe,
    getSnapshot,
    // On the server and while hydrating: the instant the server rendered at.
    () => serverNow ?? current,
  );
  return useMemo(() => new Date(ms), [ms]);
}
