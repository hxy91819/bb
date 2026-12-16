import {
  pageReloadMarkerSchema,
  pageStartSchema,
  type PageReloadMarker,
  type PageStart,
  type OperationResponse,
} from "@bb/server-contract";
import { BbHttpError } from "@bb/sdk/browser";

const RELOAD_KEY = "bb.page-reload";
const LIVE_KEY = "bb.page-live";
const START_KEY = "bb.page-start";
const PENDING_KEY = "bb.pending-page-starts";
const MAX_PENDING = 5;
const MARKER_MAX_AGE_MS = 60_000;

export function navigatePage(
  reason: PageReloadMarker["reason"],
  replacePath?: string,
) {
  try {
    window.sessionStorage.setItem(
      RELOAD_KEY,
      JSON.stringify({ reason, at: Date.now() }),
    );
  } catch {}
  if (replacePath === undefined) window.location.reload();
  else window.location.replace(replacePath);
}

function consumeMarker(now: number): PageReloadMarker | null {
  try {
    const storage = window.sessionStorage;
    const raw = storage.getItem(RELOAD_KEY);
    if (raw === null) return null;
    storage.removeItem(RELOAD_KEY);
    const marker = pageReloadMarkerSchema.parse(JSON.parse(raw));
    const age = now - marker.at;
    if (age >= 0 && age <= MARKER_MAX_AGE_MS) return marker;
  } catch {}
  return null;
}

function markPageLive() {
  try {
    window.sessionStorage.setItem(LIVE_KEY, "1");
  } catch {}
}

function markPageHidden() {
  try {
    window.sessionStorage.removeItem(LIVE_KEY);
  } catch {}
}

function restorePage(event: PageTransitionEvent) {
  if (event.persisted) markPageLive();
}

function trackPageLifetime(): boolean {
  let wasLive = false;
  try {
    wasLive = window.sessionStorage.getItem(LIVE_KEY) === "1";
  } catch {}
  markPageLive();
  window.addEventListener("pagehide", markPageHidden);
  window.addEventListener("pageshow", restorePage);
  return wasLive;
}

function elapsedSinceStart(now: number): number | null {
  try {
    const storage = window.sessionStorage;
    const previous = Number(storage.getItem(START_KEY));
    storage.setItem(START_KEY, String(now));
    if (Number.isSafeInteger(previous) && previous > 0 && previous <= now)
      return now - previous;
  } catch {}
  return null;
}

function readNavigationType(): PageStart["navigationType"] {
  const entry = performance.getEntriesByType?.("navigation")[0];
  if (entry && "type" in entry) {
    const type = entry.type;
    if (
      type === "navigate" ||
      type === "reload" ||
      type === "back_forward" ||
      type === "prerender"
    )
      return type;
  }
  switch (performance.navigation?.type) {
    case 0:
      return "navigate";
    case 1:
      return "reload";
    case 2:
      return "back_forward";
    default:
      return "unknown";
  }
}

export function readPageStart(): PageStart {
  const startedAt = Date.now();
  const navigationType = readNavigationType();
  const marker = consumeMarker(startedAt);
  const wasLive = trackPageLifetime();
  const src = document.querySelector<HTMLScriptElement>(
    'script[type="module"][src]:not([src^="/@vite/client"])',
  )?.src;
  return {
    startedAt,
    navigationType,
    marker,
    cause: marker
      ? "app"
      : wasLive
        ? "abnormal-termination"
        : navigationType === "reload"
          ? "unmarked-reload"
          : "navigation",
    sincePreviousStartMs: elapsedSinceStart(startedAt),
    userAgent: navigator.userAgent.slice(0, 1024),
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: window.devicePixelRatio,
    entry: src?.split(/[?#]/)[0].split("/").pop() || null,
  };
}

function pendingStarts(): PageStart[] {
  try {
    const raw = window.sessionStorage.getItem(PENDING_KEY);
    if (raw !== null)
      return pageStartSchema.array().max(MAX_PENDING).parse(JSON.parse(raw));
  } catch {}
  return [];
}

function savePending(starts: PageStart[]) {
  try {
    if (starts.length === 0) window.sessionStorage.removeItem(PENDING_KEY);
    else
      window.sessionStorage.setItem(
        PENDING_KEY,
        JSON.stringify(starts.slice(-MAX_PENDING)),
      );
  } catch {}
}

export async function reportPageStart(
  signedIn: boolean,
  send: (start: PageStart) => Promise<OperationResponse>,
) {
  const starts = pendingStarts();
  const current = readPageStart();
  starts.push(current);
  if (!signedIn) {
    savePending(starts);
    console.info("[bb] page start", current);
    return;
  }
  for (const [index, start] of starts.entries()) {
    try {
      await send(start);
    } catch (error) {
      console.info("[bb] page start", start);
      if (error instanceof BbHttpError && error.status === 401) {
        savePending(starts.slice(index));
        return;
      }
    }
    if (start !== current) savePending(starts.slice(index + 1, -1));
  }
}
