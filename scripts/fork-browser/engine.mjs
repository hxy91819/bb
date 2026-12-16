import assert from "node:assert/strict";
import { join } from "node:path";

export async function withWebKit(run) {
  const home = process.env.BB_WEBKIT_HOME;
  if (home) process.env.PLAYWRIGHT_BROWSERS_PATH = join(home, "pw");
  const { webkit } = await import("playwright-core");
  assert.match(webkit.executablePath(), /\/webkit-1860\//);
  const browser = await webkit.launch(
    home
      ? {
          env: {
            ...process.env,
            LD_LIBRARY_PATH: join(home, "libs/usr/lib/x86_64-linux-gnu"),
          },
        }
      : {},
  );
  try {
    assert.match(browser.version(), /^16\.4\b/);
    return await run(browser);
  } finally {
    await browser.close();
  }
}
