import assert from "node:assert/strict";
import { join } from "node:path";
import { withWebKit } from "./engine.mjs";

async function addBrowserTab(origin, thread) {
  const { revision } = await (
    await fetch(origin + "/api/v1/threads/" + thread + "/tabs")
  ).json();
  const response = await fetch(origin + "/api/v1/threads/" + thread + "/tabs", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      expectedRevision: revision,
      tabs: [
        {
          id: "browser:compat",
          desktopTarget: {
            hostId: "host_compat",
            instanceId: "probe",
            generation: "1",
          },
          kind: "browser",
          title: "Safari probe",
          environmentId: null,
          url: "https://example.org/",
        },
      ],
    }),
  });
  assert(response.ok, await response.text());
}

async function scenario(page, id, { origin, threadIds, projectId }, result) {
  const errors = result.errors;
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (
      ["warning", "error"].includes(message.type()) &&
      /checkVisibility|canParse|Provider usage refresh failed|AbortSignal.any|SyntaxError/.test(
        message.text(),
      )
    )
      errors.push(message.text().slice(0, 300));
  });
  page.setDefaultTimeout(12000);
  await page.addInitScript((scenarioId) => {
    Object.defineProperties(navigator, {
      platform: { value: "MacIntel" },
      maxTouchPoints: { value: 5 },
    });
    if (scenarioId === "browser" || scenarioId === "mermaid") {
      delete URL.canParse;
      window.missing = typeof URL.canParse;
    }
    if (scenarioId === "usage") {
      delete AbortSignal.any;
      window.missing = typeof AbortSignal.any;
    }
  }, id);
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (id === "mermaid" && url.pathname.includes("/timeline")) {
      const response = await route.fetch();
      const text = await response.text();
      const diagram =
        '\n\n```mermaid\nflowchart LR\n A-->B\n click A "https://example.org"\n```\n\n';
      const body = text.replace(
        "BENCH0 reply 159",
        "BENCH0 reply 159" + JSON.stringify(diagram).slice(1, -1),
      );
      if (body !== text) result.injected = true;
      return route.fulfill({ response, body });
    }
    return route.continue();
  });
  const usage = [];
  page.on("response", (response) => {
    if (response.url().endsWith("/rpc/getUsage"))
      usage.push({
        status: response.status(),
        ...response.request().postDataJSON(),
      });
  });
  const ready = (i) =>
    page
      .locator("[data-message-column]:visible")
      .getByText("BENCH" + i + " reply 159")
      .first()
      .waitFor();
  const url = (i) =>
    origin + "/projects/" + projectId + "/threads/" + threadIds[i];
  const rows = page.locator("[data-sidebar-thread-shortcut-target]:visible");
  await page.goto(url(0), { waitUntil: "domcontentloaded" });
  await ready(0);
  await rows.nth(1).waitFor();
  result.cold = true;
  if (id === "Control" || id === "Meta") {
    assert.equal(
      await page.evaluate(() => typeof Element.prototype.checkVisibility),
      "undefined",
    );
    assert.equal(
      await rows.nth(1).getAttribute("data-sidebar-thread-id"),
      threadIds[1],
    );
    assert.equal(
      await page.locator("[data-sidebar-thread-trailing] kbd:visible").count(),
      0,
    );
    await page.keyboard.down(id);
    await page.waitForTimeout(1250);
    result.labels = await page
      .locator("[data-sidebar-thread-trailing] kbd:visible")
      .allTextContents();
    assert(
      !(await page.locator("body").innerText()).includes(
        "bb hit an error and stopped",
      ),
    );

    assert.equal(result.labels.length, 9, "Missing shortcut labels");
    if (id === "Control") {
      await page.keyboard.press("2");
      await page.waitForURL(url(1));
      await ready(1);
      result.jump = threadIds[1];
    }
    await page.keyboard.up(id);
  } else {
    result.missing = await page.evaluate(() => window.missing);
    assert.equal(result.missing, "undefined");
    if (id === "browser") {
      const show = page.getByRole("button", { name: "Show right panel" });
      if (await show.isVisible()) await show.click();
      const tab = page.getByText("Safari probe", { exact: true }).first();
      await tab.click();
      await page.getByText("Browser tabs need the desktop app").waitFor();
      await page.getByRole("button", { name: "Open in browser" }).waitFor();
      result.external = true;
    } else if (id === "mermaid") {
      await page
        .locator('svg[aria-roledescription^="flowchart"]')
        .first()
        .waitFor();
      assert.equal(result.injected, true);
      result.flowchart = true;
      result.link = await page
        .locator('svg[aria-roledescription^="flowchart"] a')
        .first()
        .evaluate(
          (anchor) =>
            anchor.getAttribute("href") ?? anchor.getAttribute("xlink:href"),
        );
      assert.equal(result.link, "https://example.org/");
    } else if (id === "usage") {
      result.usage = usage;
      const response = page.waitForResponse(
        (r) =>
          r.url().endsWith("/plugins/bb--provider-usage/rpc/getUsage") &&
          r.request().postDataJSON()?.maxAgeMs === 300000,
      );
      await page.evaluate(() => {
        window.dispatchEvent(new Event("blur"));
        const now = Date.now;
        Date.now = () => now() + 301000;
        window.dispatchEvent(new Event("focus"));
        Date.now = now;
      });
      const refresh = await response;
      assert(refresh.ok());
      assert.equal((await refresh.json()).ok, true);
    } else assert.fail(id);
  }
  assert(
    !(await page.locator("body").innerText()).includes(
      "bb hit an error and stopped",
    ),
  );
  assert.deepEqual(errors, []);
}

export async function smoke(runtime, collection) {
  const { withFixture } = await import(
    join(collection, "scripts/browser-fixture.mjs")
  );
  return withWebKit((browser) =>
    withFixture(
      runtime,
      async (fixture) => {
        const results = [];
        for (const id of ["Meta", "Control", "usage", "mermaid", "browser"]) {
          if (id === "browser")
            await addBrowserTab(fixture.origin, fixture.threadIds[0]);
          const page = await browser.newPage({
            viewport: { width: 1194, height: 834 },
            deviceScaleFactor: 2,
            isMobile: true,
            hasTouch: true,
            serviceWorkers: "block",
          });
          const result = { id, errors: [] };
          results.push(result);
          try {
            await scenario(page, id, fixture, result);
            result.passed = true;
          } catch (error) {
            if (!browser.isConnected() || page.isClosed()) throw error;
            result.failure = error.message;
            result.body = (await page.locator("body").innerText()).slice(
              0,
              650,
            );
            result.buttons = await page
              .locator("button[aria-label]:visible")
              .evaluateAll((nodes) =>
                nodes
                  .map((n) => n.ariaLabel || n.getAttribute("aria-label"))
                  .filter((s) => /panel|browser|usage/i.test(s)),
              );
          } finally {
            await page.close();
          }
        }
        return { webkit: browser.version(), results };
      },
      { builtin: true, provider: "thread-list/thread-list" },
    ),
  );
}
