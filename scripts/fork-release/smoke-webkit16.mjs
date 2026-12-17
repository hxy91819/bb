import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
} from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const VIEWPORTS = [
  {
    name: "ipad-full",
    width: 1194,
    height: 834,
    deviceScaleFactor: 2,
    routes: ["/", "/settings", "/tools/plugins"],
  },
  {
    name: "ipad-split",
    width: 725,
    height: 506,
    deviceScaleFactor: 2,
    routes: ["/", "/settings"],
  },
];

function parseCli(argv) {
  let archive = null;
  let url = null;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--url") {
      url = argv[index + 1] ?? null;
      index += 1;
    } else if (!arg.startsWith("--") && archive === null) {
      archive = arg;
    } else {
      throw new Error(
        "Usage: node smoke-webkit16.mjs <archive.tar.gz> | --url <http://...>",
      );
    }
  }
  if ((archive === null) === (url === null)) {
    throw new Error(
      "Usage: node smoke-webkit16.mjs <archive.tar.gz> | --url <http://...>",
    );
  }
  return { archive, url };
}

async function freePort() {
  const server = createServer();
  await new Promise((done, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", done);
  });
  const address = server.address();
  const port =
    typeof address === "object" && address !== null ? address.port : 0;
  await new Promise((done, reject) =>
    server.close((error) => (error ? reject(error) : done())),
  );
  return port;
}

async function loadPlaywright() {
  process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = "1";
  const customPath = process.env.WEBKIT16_PLAYWRIGHT_PATH;
  const specifier = customPath
    ? pathToFileURL(resolve(customPath)).href
    : "playwright-core";
  return await import(specifier);
}

async function bootArchive(archiveArg) {
  const archive = resolve(archiveArg);
  const temp = await mkdtemp(join(tmpdir(), "bb-webkit16-smoke-"));
  let child;
  let output = "";

  async function stop() {
    if (child?.pid) {
      const exit = new Promise((done) => child.once("close", done));
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch {}
      await Promise.race([
        exit,
        new Promise((done) => setTimeout(done, 5000).unref()),
      ]);
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {}
    }
    child = undefined;
  }

  try {
    const expectedHash = (await readFile(`${archive}.sha256`, "utf8")).split(
      " ",
    )[0];
    const hash = createHash("sha256")
      .update(await readFile(archive))
      .digest("hex");
    if (hash !== expectedHash) throw new Error("Archive checksum mismatch");
    execFileSync("tar", ["-xzf", archive, "-C", temp]);
    const entries = await readdir(temp);
    if (entries.length !== 1) throw new Error("Expected one runtime directory");
    const runtime = join(temp, entries[0]);
    const manifest = JSON.parse(
      await readFile(join(runtime, "release.json"), "utf8"),
    );
    if (
      manifest.platform !== process.platform ||
      manifest.arch !== process.arch
    ) {
      throw new Error("Runtime platform mismatch");
    }

    const env = Object.fromEntries(
      Object.entries(process.env).filter(
        ([key]) =>
          !key.startsWith("BB_") &&
          !["NODE_OPTIONS", "NODE_PATH", "DATA_DIR"].includes(key),
      ),
    );
    delete env.CURSOR_API_KEY;
    delete env.AGY_BIN;
    env.HOME = join(temp, "home");
    env.BB_TELEMETRY = "false";
    env.npm_config_offline = "true";
    env.npm_config_logs_max = "0";
    env.PATH = join(temp, "tools");
    await mkdir(env.PATH);
    for (const tool of [
      "sh",
      "bash",
      "dirname",
      "uname",
      "env",
      "cat",
      "readlink",
      "which",
      "ps",
      "id",
      "pwd",
      "ls",
      "mkdir",
      "rm",
      "tar",
      "gzip",
    ]) {
      await symlink("/usr/bin/" + tool, join(env.PATH, tool));
    }

    const serverPort = await freePort();
    let daemonPort = await freePort();
    while (daemonPort === serverPort) daemonPort = await freePort();
    const baseUrl = `http://127.0.0.1:${serverPort}`;
    env.BB_SERVER_URL = baseUrl;

    child = spawn(
      join(runtime, "bin/bb-app"),
      [
        "--data-dir",
        join(temp, "data"),
        "--server-port",
        String(serverPort),
        "--host-daemon-port",
        String(daemonPort),
      ],
      { cwd: temp, env, detached: true, stdio: ["ignore", "pipe", "pipe"] },
    );
    child.stdout.on("data", (chunk) => {
      output += chunk;
    });
    child.stderr.on("data", (chunk) => {
      output += chunk;
    });
    child.on("error", (error) => {
      output += error.message;
    });

    const deadline = Date.now() + 120_000;
    let ready = false;
    while (Date.now() < deadline) {
      if (child.exitCode !== null || child.signalCode !== null) {
        throw new Error(`Runtime exited early\n${output}`);
      }
      try {
        const server = await fetch(`${baseUrl}/health`, {
          signal: AbortSignal.timeout(2000),
        });
        const daemon = await fetch(`http://127.0.0.1:${daemonPort}/health`, {
          signal: AbortSignal.timeout(2000),
        });
        if (server.ok && daemon.ok) {
          ready = true;
          break;
        }
      } catch {}
      await sleep(500);
    }
    if (!ready) {
      throw new Error(`Runtime health check timed out\n${output}`);
    }

    return {
      baseUrl,
      label: `${manifest.tag} ${manifest.platform}-${manifest.arch}`,
      cleanup: async () => {
        await stop();
        await rm(temp, { recursive: true, force: true, maxRetries: 5 });
      },
    };
  } catch (error) {
    await stop();
    await rm(temp, { recursive: true, force: true, maxRetries: 5 });
    throw error;
  }
}

async function waitForAppMount(page, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (page.isClosed()) throw new Error("Page closed while waiting for mount");
    const mounted = await page.evaluate(() => {
      const root = document.getElementById("root");
      if (!root) return false;
      const text = (root.textContent ?? "").trim();
      const interactive = root.querySelectorAll(
        "button, a, input, textarea, [role='button']",
      ).length;
      return root.childElementCount > 0 && (text.length > 0 || interactive > 0);
    });
    if (mounted) return;
    await sleep(250);
  }
  throw new Error("Timed out waiting for #root to render interactive UI");
}

async function runShadowDomStress(page) {
  return await page.evaluate(async () => {
    const userAgent = navigator.userAgent;
    const hasAdopted = "adoptedStyleSheets" in ShadowRoot.prototype;
    const hasPopover = "popover" in HTMLElement.prototype;

    const rules = [
      "@layer base, theme, utilities;",
      ":host { display: block; contain: layout style; color: var(--fg, #111); }",
      ":host([data-active='true']) [data-line] { background: rgba(128, 128, 128, 0.08); }",
      ":host(:has([data-selected])) [data-column-number] { font-weight: 600; }",
    ];
    for (let index = 0; index < 180; index += 1) {
      rules.push(
        `[data-line][data-kind='k${index % 12}'] [data-tok='${index}'] { color: var(--tok-${index % 8}, #334155); padding-inline: ${(index % 4) + 1}px; }`,
      );
    }
    const sharedSheet = new CSSStyleSheet();
    sharedSheet.replaceSync(rules.join("\n"));

    const scroller = document.createElement("div");
    scroller.setAttribute("data-webkit16-smoke-scroller", "true");
    scroller.style.cssText =
      "position:fixed;inset:0;overflow:auto;z-index:2147483647;background:#fff;";
    document.body.append(scroller);

    const observedSizes = [];
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        observedSizes.push(Math.round(entry.contentRect.height));
      }
    });

    const createCard = (index) => {
      const host = document.createElement("div");
      host.setAttribute("data-smoke-card", String(index));
      host.style.cssText = "height:180px;margin:12px;border:1px solid #cbd5e1;";
      const shadow = host.attachShadow({ mode: "open" });
      shadow.adoptedStyleSheets = [sharedSheet];
      const wrapper = document.createElement("div");
      wrapper.setAttribute("data-line", String(index));
      wrapper.setAttribute("data-kind", `k${index % 12}`);
      if (index % 3 === 0) wrapper.setAttribute("data-selected", "true");
      wrapper.innerHTML = `<span data-column-number="${index}">${index}</span><code data-tok="${index % 180}">const value_${index} = ${index};</code>`;
      shadow.append(wrapper);
      ro.observe(host);
      return { host, shadow };
    };

    const cards = [];
    for (let index = 0; index < 24; index += 1) {
      const card = createCard(index);
      scroller.append(card.host);
      cards.push(card);
    }

    const adoptedSet = new Set(
      cards.map((card) => card.shadow.adoptedStyleSheets[0]),
    );
    const uniqueSheets = adoptedSet.size;
    const ruleCount =
      cards[1]?.shadow.adoptedStyleSheets[0]?.cssRules.length ?? 0;

    const frame = () =>
      new Promise((resolveFrame) => requestAnimationFrame(resolveFrame));

    for (let cycle = 0; cycle < 4; cycle += 1) {
      scroller.scrollTop = scroller.scrollHeight;
      await frame();
      for (let index = 0; index < cards.length; index += 2) {
        const prev = cards[index];
        ro.unobserve(prev.host);
        prev.host.remove();
        const next = createCard(cycle * 100 + index);
        scroller.append(next.host);
        cards[index] = next;
      }
      await frame();
      scroller.scrollTop = 0;
      await frame();
    }

    ro.disconnect();
    scroller.remove();

    return {
      userAgent,
      hasAdopted,
      hasPopover,
      cardCount: cards.length,
      uniqueSheets,
      ruleCount,
      observedCount: observedSizes.length,
    };
  });
}

async function runRouteSmoke(context, baseUrl, viewport, route) {
  const page = await context.newPage();
  const crashes = [];
  const pageErrors = [];
  const failedAssets = [];
  const unexpectedReloads = [];
  let expectedNavigation = true;
  let closing = false;

  page.on("crash", () => {
    if (!closing)
      crashes.push(`WebKit page crashed in ${viewport.name} ${route}`);
  });
  page.on("pageerror", (error) => {
    if (!closing) {
      pageErrors.push(String(error?.stack || error?.message || error));
    }
  });
  page.on("response", (response) => {
    if (closing) return;
    const status = response.status();
    const url = response.url();
    if (status >= 500 || (status >= 400 && url.includes("/assets/"))) {
      failedAssets.push(`${status} ${url}`);
    }
  });
  page.on("load", () => {
    if (!closing && !expectedNavigation) {
      unexpectedReloads.push(page.url());
    }
  });

  try {
    const targetUrl = new URL(route, baseUrl).href;
    const response = await page.goto(targetUrl, {
      waitUntil: "domcontentloaded",
      timeout: 30_000,
    });
    assert.ok(
      response !== null && response.status() < 400,
      `Unexpected HTTP status ${response?.status()} for ${targetUrl}`,
    );
    await waitForAppMount(page);
    await sleep(800);
    const token = `${viewport.name}:${route}:${Date.now()}`;
    await page.evaluate((value) => {
      globalThis.__bbWebkit16SmokeToken = value;
    }, token);
    expectedNavigation = false;
    let stressResult = null;
    if (route === "/") {
      stressResult = await runShadowDomStress(page);
    }
    await sleep(400);
    const survivingToken = await page.evaluate(
      () => globalThis.__bbWebkit16SmokeToken,
    );
    assert.equal(
      survivingToken,
      token,
      `Document reloaded unexpectedly during ${viewport.name} ${route}`,
    );
    assert.equal(crashes.length, 0, crashes.join("\n"));
    assert.equal(pageErrors.length, 0, `pageerror:\n${pageErrors.join("\n")}`);
    assert.equal(
      failedAssets.length,
      0,
      `failed assets:\n${failedAssets.join("\n")}`,
    );
    assert.equal(
      unexpectedReloads.length,
      0,
      `unexpected reloads:\n${unexpectedReloads.join("\n")}`,
    );
    return stressResult;
  } finally {
    closing = true;
    await page.close();
  }
}

async function runViewportSmoke(browser, baseUrl, viewport) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: viewport.deviceScaleFactor,
    hasTouch: true,
    isMobile: false,
  });

  try {
    let stressResult = null;
    for (const route of viewport.routes) {
      const result = await runRouteSmoke(context, baseUrl, viewport, route);
      if (result !== null) stressResult = result;
    }

    assert.ok(stressResult !== null, "Missing shadow DOM stress result");
    assert.match(stressResult.userAgent, /AppleWebKit\//u);
    assert.equal(stressResult.hasAdopted, true);
    assert.equal(
      stressResult.hasPopover,
      false,
      "Expected WebKit 16.4 (without HTML popover API)",
    );
    assert.equal(
      stressResult.uniqueSheets,
      stressResult.cardCount,
      `Expected unshared adoptedStyleSheets per ShadowRoot on WebKit 16.4, got ${stressResult.uniqueSheets}/${stressResult.cardCount}`,
    );
    assert.ok(
      stressResult.ruleCount >= 180,
      `Expected cloned stylesheet rules to be preserved, got ${stressResult.ruleCount}`,
    );
    return stressResult;
  } finally {
    await context.close();
  }
}

async function main() {
  const { archive, url } = parseCli(process.argv.slice(2));
  const booted = archive ? await bootArchive(archive) : null;
  const baseUrl = booted ? booted.baseUrl : url;
  const { webkit } = await loadPlaywright();
  const executablePath = process.env.WEBKIT16_EXECUTABLE_PATH;
  const browser = await webkit.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
  });

  try {
    const version = browser.version();
    assert.match(
      version,
      /^16\./u,
      `Expected WebKit 16.x (Playwright 1.35.1), got ${version}`,
    );
    const summaries = [];
    for (const viewport of VIEWPORTS) {
      const result = await runViewportSmoke(browser, baseUrl, viewport);
      summaries.push(
        `${viewport.name}(${result.uniqueSheets}/${result.cardCount} unshared sheets, ${result.ruleCount} rules)`,
      );
    }
    const targetLabel = booted ? booted.label : baseUrl;
    process.stdout.write(
      `WebKit ${version} smoke passed (${targetLabel}): ${summaries.join(", ")}\n`,
    );
  } finally {
    await browser.close();
    if (booted) await booted.cleanup();
  }
}

await main();
