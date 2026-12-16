import { describe, expect, it } from "vitest";
import {
  installWebKit16UnsharedAdoptedStyleSheets,
  needsUnsharedAdoptedStyleSheets,
} from "./webkit16-adopted-stylesheets";

class FakeCSSStyleSheet {
  cssRules: Array<{ cssText: string }> = [];

  replaceSync(text: string): void {
    this.cssRules = text
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .map((cssText) => ({ cssText }));
  }
}

function createFakeShadowRootClass() {
  const storage = new WeakMap<object, FakeCSSStyleSheet[]>();
  class FakeShadowRoot {
    get adoptedStyleSheets(): FakeCSSStyleSheet[] {
      return storage.get(this) ?? [];
    }
    set adoptedStyleSheets(value: FakeCSSStyleSheet[]) {
      storage.set(this, [...value]);
    }
  }
  return FakeShadowRoot;
}

describe("needsUnsharedAdoptedStyleSheets", () => {
  const withAdopted = { adoptedStyleSheets: [] };
  const withoutPopover = {};
  const withPopover = { popover: "" };

  it("matches iPadOS 16.7, PWA standalone, and Playwright WebKit 16.4", () => {
    for (const userAgent of [
      "Mozilla/5.0 (iPad; CPU OS 16_7_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1",
      "Mozilla/5.0 (iPad; CPU OS 16_7_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.4 Safari/605.1.15",
    ]) {
      expect(
        needsUnsharedAdoptedStyleSheets({
          userAgent,
          shadowRootPrototype: withAdopted,
          htmlElementPrototype: withoutPopover,
        }),
      ).toBe(true);
    }
  });

  it("skips Safari 17+, Chromium, Firefox, and WebKit without adoptedStyleSheets", () => {
    expect(
      needsUnsharedAdoptedStyleSheets({
        userAgent:
          "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Mobile/15E148 Safari/604.1",
        shadowRootPrototype: withAdopted,
        htmlElementPrototype: withPopover,
      }),
    ).toBe(false);

    expect(
      needsUnsharedAdoptedStyleSheets({
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36",
        shadowRootPrototype: withAdopted,
        htmlElementPrototype: withoutPopover,
      }),
    ).toBe(false);

    expect(
      needsUnsharedAdoptedStyleSheets({
        userAgent:
          "Mozilla/5.0 (iPad; CPU OS 16_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.3 Mobile/15E148 Safari/604.1",
        shadowRootPrototype: {},
        htmlElementPrototype: withoutPopover,
      }),
    ).toBe(false);
  });
});

describe("installWebKit16UnsharedAdoptedStyleSheets", () => {
  const ipad16UA =
    "Mozilla/5.0 (iPad; CPU OS 16_7_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1";

  it("clones a shared CSSStyleSheet for subsequent ShadowRoots and preserves CSS rules", () => {
    const FakeShadowRoot = createFakeShadowRootClass();
    const dispose = installWebKit16UnsharedAdoptedStyleSheets({
      navigator: { userAgent: ipad16UA },
      ShadowRoot: FakeShadowRoot,
      HTMLElement: { prototype: {} },
      CSSStyleSheet: FakeCSSStyleSheet,
    });

    const shared = new FakeCSSStyleSheet();
    shared.replaceSync(
      ":host { display: block; }\n[data-line] { color: red; }",
    );

    const rootA = new FakeShadowRoot();
    const rootB = new FakeShadowRoot();
    const rootC = new FakeShadowRoot();

    rootA.adoptedStyleSheets = [shared];
    rootB.adoptedStyleSheets = [shared];
    rootC.adoptedStyleSheets = [shared];

    expect(rootA.adoptedStyleSheets[0]).toBe(shared);
    expect(rootB.adoptedStyleSheets[0]).not.toBe(shared);
    expect(rootC.adoptedStyleSheets[0]).not.toBe(shared);
    expect(rootC.adoptedStyleSheets[0]).not.toBe(rootB.adoptedStyleSheets[0]);
    expect(
      rootB.adoptedStyleSheets[0]?.cssRules.map((rule) => rule.cssText),
    ).toEqual([":host { display: block; }", "[data-line] { color: red; }"]);

    rootA.adoptedStyleSheets = [shared];
    expect(rootA.adoptedStyleSheets[0]).toBe(shared);

    dispose();

    const rootD = new FakeShadowRoot();
    rootD.adoptedStyleSheets = [shared];
    expect(rootD.adoptedStyleSheets[0]).toBe(shared);
  });

  it("is a no-op on Safari 17+ and idempotent when installed twice", () => {
    const FakeShadowRoot = createFakeShadowRootClass();
    const originalDescriptor = Object.getOwnPropertyDescriptor(
      FakeShadowRoot.prototype,
      "adoptedStyleSheets",
    );

    const noop = installWebKit16UnsharedAdoptedStyleSheets({
      navigator: { userAgent: ipad16UA },
      ShadowRoot: FakeShadowRoot,
      HTMLElement: { prototype: { popover: "" } },
      CSSStyleSheet: FakeCSSStyleSheet,
    });
    expect(
      Object.getOwnPropertyDescriptor(
        FakeShadowRoot.prototype,
        "adoptedStyleSheets",
      ),
    ).toEqual(originalDescriptor);
    noop();

    const disposeFirst = installWebKit16UnsharedAdoptedStyleSheets({
      navigator: { userAgent: ipad16UA },
      ShadowRoot: FakeShadowRoot,
      HTMLElement: { prototype: {} },
      CSSStyleSheet: FakeCSSStyleSheet,
    });
    const disposeSecond = installWebKit16UnsharedAdoptedStyleSheets({
      navigator: { userAgent: ipad16UA },
      ShadowRoot: FakeShadowRoot,
      HTMLElement: { prototype: {} },
      CSSStyleSheet: FakeCSSStyleSheet,
    });
    disposeSecond();

    const shared = new FakeCSSStyleSheet();
    shared.replaceSync(":host { color: blue; }");
    const r1 = new FakeShadowRoot();
    const r2 = new FakeShadowRoot();
    r1.adoptedStyleSheets = [shared];
    r2.adoptedStyleSheets = [shared];
    expect(r2.adoptedStyleSheets[0]).not.toBe(shared);

    disposeFirst();
  });
});
