import {
  pageReloadMarkerSchema,
  type PageReloadMarker,
  type PageStart,
} from "@bb/server-contract";

const RELOAD_KEY = "bb.page-reload";
const START_KEY = "bb.page-start";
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
  const src = document.querySelector<HTMLScriptElement>(
    'script[type="module"][src]',
  )?.src;
  return {
    startedAt,
    navigationType,
    marker,
    cause: marker
      ? "app"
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
