#!/usr/bin/env node
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const baseUrl = (process.argv[2] ?? "http://127.0.0.1:38886").replace(
  /\/+$/u,
  "",
);

async function checkProviderLogos() {
  const res = await fetch(`${baseUrl}/api/v1/system/providers`);
  if (!res.ok) throw new Error(`GET /api/v1/system/providers -> ${res.status}`);
  const body = await res.json();
  const list = Array.isArray(body)
    ? body
    : (body.providers ?? body.agents ?? []);
  const failures = [];
  for (const id of ["acp-agy", "acp-cursor-sdk"]) {
    const p = list.find((entry) => entry.id === id);
    if (!p) continue;
    if (!p.logoUrl) {
      failures.push(
        `${id}: expected logoUrl, got icon=${JSON.stringify(p.icon)}`,
      );
    }
  }
  return { checked: list.length, failures };
}

async function checkViewport(label, contextOptions, expected) {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext(contextOptions);
  const page = await ctx.newPage();
  const failures = [];
  try {
    await page.goto(`${baseUrl}/`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1000);

    const sidebarVisible = await page
      .locator('[data-sidebar="sidebar"]')
      .isVisible()
      .catch(() => false);
    if (!sidebarVisible) {
      const toggle = page.locator('button[aria-label*="sidebar" i]').first();
      if (await toggle.isVisible().catch(() => false)) {
        await toggle.click();
        await page.waitForTimeout(600);
      }
    }

    const sidebar = await page.evaluate(() => {
      const sb = document.querySelector('[data-sidebar="sidebar"]');
      if (!sb) return null;
      const nav = [];
      for (const el of sb.querySelectorAll("a, button")) {
        const text = (el.textContent || "").trim();
        if (["New thread", "Usage", "Todo", "More"].includes(text)) {
          const ic = el.querySelector("[data-icon-root], svg");
          const ir = ic?.getBoundingClientRect();
          const sp = Array.from(el.querySelectorAll("span")).find(
            (s) => (s.textContent || "").trim() === text,
          );
          const sr = sp?.getBoundingClientRect();
          if (ir && sr && ir.width > 0) {
            nav.push({
              text,
              iconW: +ir.width.toFixed(1),
              iconCX: +(ir.x + ir.width / 2).toFixed(1),
              textX: +sr.x.toFixed(1),
            });
          }
        }
      }
      const rows = [];
      for (const wrap of Array.from(
        sb.querySelectorAll("[data-sidebar-thread-provider]"),
      ).slice(0, 12)) {
        const wr = wrap.getBoundingClientRect();
        const row =
          wrap.closest("[data-sidebar-rename-row], li") ||
          wrap.parentElement?.parentElement?.parentElement;
        const title = row?.querySelector(".bb-thread-title");
        const tr = title?.getBoundingClientRect();
        const badge =
          row?.querySelector("[data-sidebar-thread-project-name]") ||
          Array.from(row?.querySelectorAll("span") ?? []).find((s) =>
            (s.getAttribute("title") || "").startsWith("Project:"),
          );
        const br = badge?.getBoundingClientRect();
        if (wr.width > 0 && tr) {
          rows.push({
            provider: wrap.getAttribute("data-sidebar-thread-provider"),
            boxW: +wr.width.toFixed(1),
            boxCX: +(wr.x + wr.width / 2).toFixed(1),
            titleX: +tr.x.toFixed(1),
            badge: br
              ? {
                  right: +br.right.toFixed(1),
                  h: +br.height.toFixed(1),
                  fontSize: parseFloat(getComputedStyle(badge).fontSize),
                }
              : null,
          });
        }
      }
      const headingEls = Array.from(
        sb.querySelectorAll("[data-sidebar-date-group-heading]"),
      );
      const headings = (
        headingEls.length > 0
          ? headingEls
          : Array.from(sb.querySelectorAll("div")).filter(
              (d) =>
                d.children.length === 0 &&
                ["Today", "Yesterday"].includes((d.textContent || "").trim()),
            )
      ).map((h) => {
        const r = h.getBoundingClientRect();
        const cs = getComputedStyle(h);
        return {
          text: (h.textContent || "").trim(),
          textX: +(r.x + parseFloat(cs.paddingLeft)).toFixed(1),
          fontSize: parseFloat(cs.fontSize),
          textTransform: cs.textTransform,
        };
      });
      return { nav, rows, headings };
    });

    if (!sidebar) {
      failures.push(`${label}: sidebar not found`);
    } else {
      const refNav = sidebar.nav[0];
      if (refNav && sidebar.rows.length > 0) {
        for (const row of sidebar.rows) {
          if (Math.abs(row.boxCX - refNav.iconCX) > 1) {
            failures.push(
              `${label}: row(${row.provider}) iconCX=${row.boxCX} != nav iconCX=${refNav.iconCX}`,
            );
            break;
          }
          if (Math.abs(row.titleX - refNav.textX) > 1) {
            failures.push(
              `${label}: row(${row.provider}) titleX=${row.titleX} != nav textX=${refNav.textX}`,
            );
            break;
          }
        }
      }
      const badged = sidebar.rows.filter((r) => r.badge !== null);
      if (badged.length >= 2) {
        const rights = badged.map((r) => r.badge.right);
        const spread = Math.max(...rights) - Math.min(...rights);
        if (spread > 1.5) {
          failures.push(
            `${label}: badge right-edge spread=${spread.toFixed(1)}px (${rights.join(",")})`,
          );
        }
      }
      for (const r of badged) {
        if (r.badge.fontSize > expected.maxBadgeFontPx) {
          failures.push(
            `${label}: badge fontSize=${r.badge.fontSize}px > ${expected.maxBadgeFontPx}px`,
          );
          break;
        }
      }
      for (const h of sidebar.headings) {
        if (Math.abs(h.textX - 16) > 1) {
          failures.push(
            `${label}: date heading "${h.text}" textX=${h.textX} != 16`,
          );
        }
        if (h.fontSize > expected.maxBadgeFontPx) {
          failures.push(
            `${label}: date heading "${h.text}" fontSize=${h.fontSize}px > ${expected.maxBadgeFontPx}px`,
          );
        }
        if (h.textTransform !== "uppercase") {
          failures.push(
            `${label}: date heading "${h.text}" textTransform=${h.textTransform}`,
          );
        }
      }
    }

    const firstHref = await page
      .locator('a[href*="/threads/"]')
      .first()
      .getAttribute("href")
      .catch(() => null);
    let headerBtns = [];
    if (firstHref) {
      await page.goto(`${baseUrl}${firstHref}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(800);
      headerBtns = await page.evaluate(() => {
        const header =
          document.querySelector("header") ||
          document.querySelector("[data-thread-header]");
        if (!header) return [];
        return Array.from(header.querySelectorAll("button"))
          .map((b) => {
            const r = b.getBoundingClientRect();
            const ic = b.querySelector("[data-icon-root], svg");
            const ir = ic?.getBoundingClientRect();
            return {
              label:
                b.getAttribute("aria-label") ||
                b.getAttribute("title") ||
                (b.textContent || "").trim(),
              w: +r.width.toFixed(1),
              h: +r.height.toFixed(1),
              iconW: ir ? +ir.width.toFixed(1) : null,
              iconH: ir ? +ir.height.toFixed(1) : null,
            };
          })
          .filter((b) => b.iconW !== null && b.w > 0);
      });
      const searchBtn = headerBtns.find((b) =>
        b.label.toLowerCase().includes("find in conversation"),
      );
      if (!searchBtn) {
        failures.push(
          `${label}: Find in conversation button not found in header`,
        );
      } else {
        if (Math.abs(searchBtn.w - expected.headerBtnPx) > 1) {
          failures.push(
            `${label}: SearchButton width=${searchBtn.w}px != ${expected.headerBtnPx}px`,
          );
        }
        if (Math.abs(searchBtn.iconW - expected.headerIconPx) > 1) {
          failures.push(
            `${label}: SearchButton icon=${searchBtn.iconW}px != ${expected.headerIconPx}px`,
          );
        }
      }
    }

    return { label, sidebar, headerBtns, failures };
  } finally {
    await browser.close();
  }
}

const providers = await checkProviderLogos();
const desktop = await checkViewport(
  "desktop-1280",
  { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 },
  { headerBtnPx: 28, headerIconPx: 16, maxBadgeFontPx: 11 },
);
const mobile = await checkViewport(
  "mobile-402-coarse",
  {
    viewport: { width: 402, height: 874 },
    deviceScaleFactor: 3,
    hasTouch: true,
    isMobile: true,
  },
  { headerBtnPx: 36, headerIconPx: 20, maxBadgeFontPx: 12 },
);

const allFailures = [
  ...providers.failures,
  ...desktop.failures,
  ...mobile.failures,
];

console.log(
  JSON.stringify(
    {
      baseUrl,
      providers,
      desktop: {
        nav: desktop.sidebar?.nav?.[0],
        sampleRow: desktop.sidebar?.rows?.[0],
        headings: desktop.sidebar?.headings,
        searchBtn: desktop.headerBtns.find((b) =>
          b.label.toLowerCase().includes("find in conversation"),
        ),
        failures: desktop.failures,
      },
      mobile: {
        nav: mobile.sidebar?.nav?.[0],
        sampleRow: mobile.sidebar?.rows?.[0],
        headings: mobile.sidebar?.headings,
        searchBtn: mobile.headerBtns.find((b) =>
          b.label.toLowerCase().includes("find in conversation"),
        ),
        failures: mobile.failures,
      },
    },
    null,
    2,
  ),
);

if (allFailures.length > 0) {
  console.error("\nUI geometry verification FAILED:");
  for (const f of allFailures) console.error(" -", f);
  process.exit(1);
}
console.log("\nUI geometry verification PASSED.");
