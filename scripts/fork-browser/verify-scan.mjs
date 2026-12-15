import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scan } from "./scan.mjs";

export async function verifyScan() {
  const root = mkdtempSync(join(tmpdir(), "scan-"));
  try {
    const app = join(root, "node_modules/bb-app/app/dist");
    const plugin = join(
      root,
      "node_modules/bb-app/server/dist/builtin-plugins/test",
    );
    mkdirSync(app, { recursive: true });
    mkdirSync(join(plugin, "dist"), { recursive: true });
    writeFileSync(
      join(plugin, "package.json"),
      JSON.stringify({ bb: { app: "./dist/app.js" } }),
    );
    writeFileSync(
      join(app, "index.js"),
      'if(typeof URL.canParse==="function")URL.canParse(url);else new URL(url);',
    );
    await assert.rejects(scan(root), /app.js/);
    writeFileSync(
      join(plugin, "dist/app.js"),
      "URL.canParse(url);AbortSignal.any([]);URL['canParse'](url);",
    );
    writeFileSync(join(app, "vendor.js"), "using example = create();");
    const result = await scan(root);
    assert.deepEqual(result.blocked.map((item) => item.feature).sort(), [
      "AbortSignal.any",
      "URL.canParse",
      "URL.canParse",
      "syntax",
    ]);
    const assets = join(app, "assets");
    mkdirSync(assets);
    const chunk = join(assets, "chunk-WGJ4HU3W-example.js");
    writeFileSync(
      chunk,
      "function o(e){return URL.canParse(e)};n.difference(s);URL.canParse(other)",
    );
    const before = await scan(root);
    assert.equal(
      before.blocked.filter((item) => item.file.endsWith("example.js")).length,
      2,
    );
    assert.deepEqual(
      before.review.map((item) => item.feature),
      ["Set.difference"],
    );
    assert.deepEqual(before.waived, []);
    writeFileSync(
      join(assets, "thread-detail-test.js"),
      "typeof URL.canParse!=`function`&&(URL.canParse=(e,t)=>{try{return new URL(e,t),!0}catch{return!1}})",
    );
    const after = await scan(root);
    assert.deepEqual(
      after.waived.map((item) => item.call),
      ["URL.canParse(e)"],
    );
    assert(after.waived[0].reason.trim());
    assert.deepEqual(
      after.blocked
        .filter((item) => item.file.endsWith("example.js"))
        .map((item) => item.call),
      ["URL.canParse(other)"],
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
