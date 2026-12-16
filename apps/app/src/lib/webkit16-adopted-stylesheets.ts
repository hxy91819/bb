interface AdoptedStyleSheetsEnv {
  readonly userAgent: string;
  readonly shadowRootPrototype: object | null | undefined;
  readonly htmlElementPrototype: object | null | undefined;
}

interface ShadowStyleSheetLike {
  readonly cssRules: ArrayLike<{ readonly cssText: string }>;
  replaceSync(text: string): void;
}

type StyleSheetConstructorLike = new () => ShadowStyleSheetLike;

interface AdoptedStyleSheetsWindow {
  readonly navigator: { readonly userAgent: string };
  readonly ShadowRoot?: { readonly prototype: object };
  readonly HTMLElement?: { readonly prototype: object };
  readonly CSSStyleSheet?: StyleSheetConstructorLike;
}

const INSTALLED_MARKER = Symbol("bb.webkit16UnsharedAdoptedStyleSheets");

export function needsUnsharedAdoptedStyleSheets({
  userAgent,
  shadowRootPrototype,
  htmlElementPrototype,
}: AdoptedStyleSheetsEnv): boolean {
  const isWebKit =
    /\bAppleWebKit\//u.test(userAgent) &&
    !/\b(?:Chrome|Chromium|CriOS|FxiOS|Edg|EdgiOS|OPR|Android)\b/u.test(
      userAgent,
    );
  if (!isWebKit) return false;
  if (
    shadowRootPrototype == null ||
    !("adoptedStyleSheets" in shadowRootPrototype)
  ) {
    return false;
  }
  if (htmlElementPrototype == null) return false;
  return !("popover" in htmlElementPrototype);
}

function serializeRules(sheet: ShadowStyleSheetLike): string | null {
  try {
    const rules = sheet.cssRules;
    const parts: string[] = [];
    for (let index = 0; index < rules.length; index += 1) {
      const rule = rules[index];
      if (rule !== undefined) parts.push(rule.cssText);
    }
    return parts.join("\n");
  } catch {
    return null;
  }
}

function getOwnAdoptedStyleSheetsDescriptor(
  proto: object,
): PropertyDescriptor | undefined {
  let cursor: object | null = proto;
  while (cursor !== null) {
    const descriptor = Object.getOwnPropertyDescriptor(
      cursor,
      "adoptedStyleSheets",
    );
    if (descriptor !== undefined) return descriptor;
    cursor = Object.getPrototypeOf(cursor) as object | null;
  }
  return undefined;
}

export function installWebKit16UnsharedAdoptedStyleSheets(
  win: AdoptedStyleSheetsWindow = window,
): () => void {
  const shadowRootProto = win.ShadowRoot?.prototype;
  const htmlElementProto = win.HTMLElement?.prototype;
  const StyleSheetCtor = win.CSSStyleSheet;
  if (
    shadowRootProto === undefined ||
    StyleSheetCtor === undefined ||
    !needsUnsharedAdoptedStyleSheets({
      userAgent: win.navigator.userAgent,
      shadowRootPrototype: shadowRootProto,
      htmlElementPrototype: htmlElementProto,
    })
  ) {
    return () => {};
  }

  const descriptor = getOwnAdoptedStyleSheetsDescriptor(shadowRootProto);
  if (
    descriptor === undefined ||
    descriptor.get === undefined ||
    descriptor.set === undefined ||
    descriptor.configurable === false
  ) {
    return () => {};
  }

  const existingSetter = descriptor.set as ((value: unknown) => void) & {
    [INSTALLED_MARKER]?: boolean;
  };
  if (existingSetter[INSTALLED_MARKER]) {
    return () => {};
  }

  const originalGet = descriptor.get;
  const originalSet = descriptor.set;
  const hadOwnDescriptor =
    Object.getOwnPropertyDescriptor(shadowRootProto, "adoptedStyleSheets") !==
    undefined;

  const adoptedOnce = new WeakSet<ShadowStyleSheetLike>();
  const ownerBySheet = new WeakMap<ShadowStyleSheetLike, WeakRef<object>>();
  const cssTextCache = new WeakMap<ShadowStyleSheetLike, string>();

  const cloneSheet = (sheet: ShadowStyleSheetLike): ShadowStyleSheetLike => {
    let cssText = cssTextCache.get(sheet);
    if (cssText === undefined) {
      const serialized = serializeRules(sheet);
      if (serialized === null) return sheet;
      cssText = serialized;
      if (cssText.length > 0) {
        cssTextCache.set(sheet, cssText);
      }
    }
    try {
      const copy = new StyleSheetCtor();
      copy.replaceSync(cssText);
      return copy;
    } catch {
      return sheet;
    }
  };

  const wrappedSet = Object.assign(
    function setUnsharedAdoptedStyleSheets(
      this: object,
      sheets: Iterable<ShadowStyleSheetLike>,
    ) {
      const next: ShadowStyleSheetLike[] = [];
      for (const sheet of sheets) {
        const owner = ownerBySheet.get(sheet)?.deref();
        if (owner === this || !adoptedOnce.has(sheet)) {
          adoptedOnce.add(sheet);
          ownerBySheet.set(sheet, new WeakRef(this));
          next.push(sheet);
        } else {
          const copy = cloneSheet(sheet);
          adoptedOnce.add(copy);
          ownerBySheet.set(copy, new WeakRef(this));
          next.push(copy);
        }
      }
      originalSet.call(this, next);
    },
    { [INSTALLED_MARKER]: true as const },
  );

  Object.defineProperty(shadowRootProto, "adoptedStyleSheets", {
    configurable: true,
    enumerable: descriptor.enumerable ?? true,
    get() {
      return originalGet.call(this);
    },
    set: wrappedSet,
  });

  return () => {
    const current = Object.getOwnPropertyDescriptor(
      shadowRootProto,
      "adoptedStyleSheets",
    );
    if (current?.set !== wrappedSet) return;
    if (hadOwnDescriptor) {
      Object.defineProperty(shadowRootProto, "adoptedStyleSheets", descriptor);
    } else {
      Reflect.deleteProperty(shadowRootProto, "adoptedStyleSheets");
    }
  };
}
