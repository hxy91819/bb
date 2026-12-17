export function bindTabletFocus(
  editor: HTMLElement,
  device: Pick<
    Navigator,
    "userAgent" | "platform" | "maxTouchPoints"
  > = navigator,
) {
  const tablet =
    /\biPad\b/u.test(device.userAgent) ||
    (device.platform === "MacIntel" && device.maxTouchPoints > 1);
  if (!tablet || !device.userAgent.includes("AppleWebKit/")) return () => {};
  const viewport = window.visualViewport;
  let touch = false;
  let baseline: { width: number; height: number } | null = null;
  let keyboardShown = false;
  const reset = () => {
    baseline = null;
    keyboardShown = false;
  };
  const focus = () => {
    reset();
    if (viewport?.scale === 1)
      baseline = { width: viewport.width, height: viewport.height };
  };
  const keyboardOpen = () =>
    !!(viewport && baseline && baseline.height - viewport.height >= 80);
  const resize = () => {
    if (!viewport || viewport.scale !== 1 || viewport.width !== baseline?.width)
      reset();
    else if (keyboardOpen()) keyboardShown = true;
  };
  const pointer = (e: PointerEvent) => {
    touch = e.pointerType === "touch" && e.isPrimary;
  };
  const tap = (e: MouseEvent) => {
    const primary = touch;
    touch = false;
    if (
      !primary ||
      window.innerWidth < 768 ||
      e.button !== 0 ||
      e.defaultPrevented ||
      !(e.target instanceof HTMLElement) ||
      e.target.closest('a,button,[contenteditable="false"]')
    )
      return;
    if (document.activeElement === editor) {
      if (!keyboardShown || keyboardOpen()) return;
      editor.blur();
      if (!editor.isConnected || document.activeElement !== document.body)
        return;
    }
    editor.focus({ preventScroll: true });
  };
  editor.addEventListener("focus", focus, true);
  editor.addEventListener("blur", reset, true);
  editor.addEventListener("pointerdown", pointer, true);
  editor.addEventListener("mousedown", tap, true);
  viewport?.addEventListener("resize", resize);
  return () => {
    editor.removeEventListener("focus", focus, true);
    editor.removeEventListener("blur", reset, true);
    editor.removeEventListener("pointerdown", pointer, true);
    editor.removeEventListener("mousedown", tap, true);
    viewport?.removeEventListener("resize", resize);
  };
}
