export function combineAbortSignals(signals: AbortSignal[]) {
  if (typeof AbortSignal.any === "function") {
    return { signal: AbortSignal.any(signals), dispose: () => {} };
  }

  const controller = new AbortController();
  const listeners = new Map<AbortSignal, () => void>();
  const dispose = () => {
    for (const [signal, listener] of listeners) {
      signal.removeEventListener("abort", listener);
    }
    listeners.clear();
  };

  for (const signal of signals) {
    if (listeners.has(signal)) continue;
    const abort = () => {
      dispose();
      controller.abort(signal.reason);
    };
    if (signal.aborted) {
      abort();
      break;
    }
    listeners.set(signal, abort);
    signal.addEventListener("abort", abort);
  }
  return { signal: controller.signal, dispose };
}
