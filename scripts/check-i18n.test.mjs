import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { runI18nCheck } from "./check-i18n.mjs";

function createFixture(files) {
  const dir = mkdtempSync(join(tmpdir(), "bb-check-i18n-"));
  for (const [rel, content] of Object.entries(files)) {
    const full = join(dir, rel);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content, "utf8");
  }
  return dir;
}

const VALID_BASELINE = JSON.stringify({
  version: 1,
  total: 0,
  files: {},
});

const VALID_COMPONENT = `
import { createAppI18n } from "@/lib/i18n/create-namespace";

const sampleI18n = createAppI18n("sample-widget", {
  en: {
    save: "Save {count} items",
    placeholder: "Search items…",
    close: "Close dialog",
    savedToast: "Saved changes",
  },
  "zh-CN": {
    save: "保存 {count} 个项目",
    placeholder: "搜索项目…",
    close: "关闭弹窗",
    savedToast: "已保存更改",
  },
  "zh-TW": {
    save: "儲存 {count} 個項目",
    placeholder: "搜尋項目…",
    close: "關閉對話框",
    savedToast: "已儲存變更",
  },
});

export function SampleWidget() {
  const { t } = sampleI18n.useTranslate();
  console.warn("Internal diagnostic log should not trigger i18n check");
  const endpoint = "/api/v1/system/config";
  const docsUrl = "https://example.com/docs";
  return (
    <div className="flex items-center gap-2" data-endpoint={endpoint} data-url={docsUrl}>
      <input placeholder={t("placeholder")} />
      <button aria-label={t("close")} onClick={() => toast.success(t("savedToast"))}>
        {t("save", { count: 2 })}
      </button>
      <code>npm install @get-bb/plugin-sdk</code>
    </div>
  );
}
`;

await test("passes on properly translated TSX, non-UI strings, URLs, logs, and test files", () => {
  const dir = createFixture({
    "scripts/i18n-baseline.json": VALID_BASELINE,
    "apps/app/src/components/SampleWidget.tsx": VALID_COMPONENT,
    "apps/app/src/components/SampleWidget.test.tsx": `
      export function TestHarness() {
        return <button>Hardcoded test button text is ignored</button>;
      }
    `,
    "apps/app/src/components/SampleWidget.stories.tsx": `
      export function Story() {
        return <button>Hardcoded story copy is ignored</button>;
      }
    `,
  });
  try {
    const result = runI18nCheck({ rootDir: dir });
    assert.equal(result.ok, true, result.failures.join("\n"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

await test("fails on hardcoded button text, placeholder, aria-label, toast, and dialog copy", () => {
  const cases = [
    {
      name: "button JSX text",
      code: `export function A() { return <button>Save changes</button>; }`,
      pattern: /jsx-text/,
    },
    {
      name: "input placeholder",
      code: `export function B() { return <input placeholder="Enter project name" />; }`,
      pattern: /jsx-attr:placeholder/,
    },
    {
      name: "aria-label",
      code: `export function C() { return <button aria-label="Close settings panel" />; }`,
      pattern: /jsx-attr:aria-label/,
    },
    {
      name: "toast error",
      code: `export function D() { toast.error("Failed to save settings"); return <div />; }`,
      pattern: /\[toast\]/,
    },
    {
      name: "dialog copy",
      code: `export function E() { return <DialogTitle>Delete this item?</DialogTitle>; }`,
      pattern: /jsx-text/,
    },
  ];

  for (const testCase of cases) {
    const dir = createFixture({
      "scripts/i18n-baseline.json": VALID_BASELINE,
      "apps/app/src/components/Target.tsx": testCase.code,
    });
    try {
      const result = runI18nCheck({ rootDir: dir });
      assert.equal(result.ok, false, `Expected ${testCase.name} to fail`);
      assert.match(result.failures.join("\n"), testCase.pattern);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

await test("fails on business-layer hardcoded locale branches (zh-CN or !== en)", () => {
  const dir = createFixture({
    "scripts/i18n-baseline.json": VALID_BASELINE,
    "apps/app/src/lib/bad-branch.ts": `
      export function label(locale: string) {
        return locale === "zh-CN" ? "关闭" : "Off";
      }
    `,
    "plugins/demo/app.tsx": `
      export function format(locale: string) {
        return locale !== "en" ? "非英文" : "English";
      }
    `,
  });
  try {
    const result = runI18nCheck({ rootDir: dir });
    assert.equal(result.ok, false);
    const combined = result.failures.join("\n");
    assert.match(combined, /bad-branch\.ts.*hardcoded locale branch/);
    assert.match(combined, /plugins\/demo\/app\.tsx.*hardcoded locale branch/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

await test("fails on missing dictionary keys, extra keys, empty values, and placeholder mismatches", () => {
  const dir = createFixture({
    "scripts/i18n-baseline.json": VALID_BASELINE,
    "apps/app/src/lib/broken-dict.ts": `
      import { createAppI18n } from "@/lib/i18n/create-namespace";
      export const brokenI18n = createAppI18n("broken", {
        en: {
          greeting: "Hello {name}",
          onlyInEn: "Only English",
        },
        "zh-CN": {
          greeting: "你好 {user}",
          extraKey: "多余的键",
        },
        "zh-TW": {
          greeting: "   ",
          onlyInEn: "僅英文",
        },
      });
    `,
  });
  try {
    const result = runI18nCheck({ rootDir: dir });
    assert.equal(result.ok, false);
    const combined = result.failures.join("\n");
    assert.match(combined, /placeholder mismatch for "greeting" in "zh-CN"/);
    assert.match(combined, /locale "zh-CN" is missing key "onlyInEn"/);
    assert.match(combined, /locale "zh-CN" has extra key "extraKey"/);
    assert.match(
      combined,
      /locale "zh-TW" has empty string for key "greeting"/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

await test("per-file ratchet rejects removing a literal from file A while adding a new one to file B", () => {
  const dir = createFixture({
    "scripts/i18n-baseline.json": JSON.stringify({
      version: 1,
      total: 1,
      files: {
        "apps/app/src/components/OldFile.tsx": 1,
      },
    }),
    "apps/app/src/components/OldFile.tsx": `export function OldFile() { return <div />; }`,
    "apps/app/src/components/NewFile.tsx": `export function NewFile() { return <button>Untranslated button</button>; }`,
  });
  try {
    const result = runI18nCheck({ rootDir: dir });
    assert.equal(result.ok, false);
    assert.match(
      result.failures.join("\n"),
      /New hardcoded user-visible literal\(s\) in apps\/app\/src\/components\/NewFile\.tsx: 1 > baseline 0/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

await test("validates plugin sidecar locales/*.json parity and schema", () => {
  const dir = createFixture({
    "scripts/i18n-baseline.json": VALID_BASELINE,
    "plugins/demo/locales/zh-CN.json": JSON.stringify({
      manifest: { name: "示例" },
      commands: { "demo.run": { title: "运行" } },
    }),
    "plugins/demo/locales/zh-TW.json": JSON.stringify({
      manifest: { name: "範例" },
      unknownSection: {},
    }),
  });
  try {
    const result = runI18nCheck({ rootDir: dir });
    assert.equal(result.ok, false);
    const combined = result.failures.join("\n");
    assert.match(combined, /unknown top-level section "unknownSection"/);
    assert.match(combined, /missing key "commands\.demo\.run\.title"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
