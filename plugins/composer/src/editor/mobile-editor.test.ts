// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { expect, it } from "vitest";
import { promptEditorExtensions } from "./prompt-editor-extensions";
import { vi } from "vitest";
import { bindTabletFocus } from "./tablet-focus";

it("removes only the tapped quote and returns focus to the editor", () => {
  const editor = new Editor({
    extensions: promptEditorExtensions({ getPlaceholder: () => "" }),
    content:
      "<blockquote>first</blockquote><p>body</p><blockquote>second</blockquote><p>end</p>",
  });
  try {
    document.body.append(editor.view.dom);
    const remove = editor.view.dom.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove quote"]',
    );
    expect(remove).toBeTruthy();
    const icon = remove?.querySelector("svg");
    expect(icon).toBeTruthy();
    icon?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(editor.getHTML()).toBe(
      "<p>body</p><blockquote><p>second</p></blockquote><p>end</p>",
    );
    expect(editor.view.hasFocus()).toBe(true);
  } finally {
    editor.destroy();
  }
});

it("focuses a wide iPad touch without scrolling and leaves caret taps alone", () => {
  const editor = document.createElement("div");
  editor.tabIndex = 0;
  document.body.append(editor);
  const viewport = Object.assign(new EventTarget(), {
    scale: 1,
    width: 1024,
    height: 768,
  });
  vi.stubGlobal("visualViewport", viewport);
  const focus = vi.spyOn(editor, "focus");
  const dispose = bindTabletFocus(editor, {
    userAgent: "iPad AppleWebKit/605",
    platform: "iPad",
    maxTouchPoints: 5,
  });
  const tap = () => {
    editor.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerType: "touch",
        isPrimary: true,
      }),
    );
    editor.dispatchEvent(new MouseEvent("mousedown"));
  };
  try {
    tap();
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    tap();
    viewport.height = 448;
    viewport.dispatchEvent(new Event("resize"));
    tap();
    expect(focus).toHaveBeenCalledTimes(1);
    viewport.height = 768;
    viewport.dispatchEvent(new Event("resize"));
    tap();
    expect(focus).toHaveBeenCalledTimes(2);
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
  } finally {
    dispose();
    vi.unstubAllGlobals();
    editor.remove();
  }
});

it.each([
  ["desktop", "MacIntel", 0, 1024, "touch", "p"],
  ["narrow", "iPad", 5, 767, "touch", "p"],
  ["mouse", "iPad", 5, 1024, "mouse", "p"],
  ["control", "iPad", 5, 1024, "touch", "button"],
  ["link", "iPad", 5, 1024, "touch", "a"],
] as const)(
  "leaves %s interaction to the browser",
  (_, platform, maxTouchPoints, width, pointerType, tag) => {
    const editor = document.createElement("div");
    const child = editor.appendChild(document.createElement(tag));
    vi.stubGlobal("innerWidth", width);
    const focus = vi.spyOn(editor, "focus");
    const dispose = bindTabletFocus(editor, {
      userAgent: platform + " AppleWebKit/605",
      platform,
      maxTouchPoints,
    });
    try {
      child.dispatchEvent(
        new PointerEvent("pointerdown", { pointerType, isPrimary: true }),
      );
      child.dispatchEvent(new MouseEvent("mousedown"));
      expect(focus).not.toHaveBeenCalled();
    } finally {
      dispose();
      vi.unstubAllGlobals();
    }
  },
);
