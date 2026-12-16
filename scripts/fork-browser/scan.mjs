import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { parse } from "acorn";
import { fullAncestor } from "acorn-walk";
import { withWebKit } from "./engine.mjs";

function bundles(runtime) {
  const root = join(runtime, "node_modules/bb-app");
  const app = join(root, "app/dist");
  const plugins = join(root, "server/dist/builtin-plugins");
  const files = readdirSync(app, { recursive: true })
    .filter((name) => /\.[cm]?js$/.test(name))
    .map((name) => join(app, name));
  const appFiles = files.length;
  assert(appFiles > 0, "Missing app bundles");
  for (const name of readdirSync(plugins, { withFileTypes: true })) {
    if (!name.isDirectory()) continue;
    const dir = join(plugins, name.name);
    const manifest = JSON.parse(
      readFileSync(join(dir, "package.json"), "utf8"),
    );
    if (manifest.bb?.app) files.push(join(dir, manifest.bb.app));
  }
  assert(files.length > appFiles, "Missing builtin app bundles");
  return { root, files, appFiles, pluginFiles: files.length - appFiles };
}

async function syntax(page, code) {
  return page.evaluate(async (text) => {
    const url = URL.createObjectURL(
      new Blob(['import "bb-parse-only";\n', text], {
        type: "text/javascript",
      }),
    );
    try {
      await import(url);
      throw Error("Parser sentinel missing");
    } catch (error) {
      if (error instanceof SyntaxError) return error.message;
      if (error instanceof TypeError && error.message.includes("bb-parse-only"))
        return null;
      throw error;
    } finally {
      URL.revokeObjectURL(url);
    }
  }, code);
}

function exceptions() {
  return [
    [
      "boot-vendor-",
      "Element.checkVisibility",
      "n?!r.checkVisibility({checkVisibilityCSS:!0}):Wv(r,{upTo:t})",
      "findVisible checks the parent method before testing descendants, with a layout fallback.",
    ],
    ...["chunk-NGNAAXSQ-", "usecaseDiagram-RDK6N6HP-"].map((file) => [
      file,
      "Object.groupBy",
      ".allProductions,i=Object.groupBy(r,",
      "Mermaid production Langium sets skipValidations, bypassing Chevrotain grammar validation.",
    ]),
    ...["chunk-WGJ4HU3W-", "dist-_FAXQC-B"].map((file) => [
      file,
      "URL.canParse",
      "(e){return URL.canParse(e)}",
      "Mermaid sanitize-url runs after the loader installs a fallback. The linked flowchart smoke tests this path.",
    ]),
  ];
}

export async function scan(runtime) {
  const { root, files, appFiles, pluginFiles } = bundles(runtime);
  const { default: plugin } = await import(resolve("scripts/safari/rule.mjs"));
  const blocked = [];
  const review = [];
  const waived = [];
  const pending = exceptions();
  let fallback = false;
  return withWebKit(async (browser) => {
    const page = await browser.newPage();
    assert.equal(await syntax(page, "export default 1"), null);
    assert(await syntax(page, "export default ("));
    for (const path of files) {
      const file = relative(root, path);
      const text = readFileSync(path, "utf8");
      assert(text.trim(), "Empty " + file);
      const error = await syntax(page, text);
      if (error !== null) {
        blocked.push({ file, feature: "syntax", error });
        continue;
      }
      if (
        file.startsWith("app/dist/assets/thread-detail-") &&
        text.includes(
          "typeof URL.canParse!=`function`&&(URL.canParse=(e,t)=>{try{return new URL(e,t),!0}catch{return!1}})",
        )
      )
        fallback = true;
      const getText = (node) => text.slice(node.start, node.end);
      const visitors = plugin.rules.compat.create({
        filename: path,
        sourceCode: { text, getText },
        report({ node, message }) {
          const feature = message.split(" ")[0];
          const item = {
            file,
            feature,
            offset: node.start,
            call: getText(node).slice(0, 130),
            context: text
              .slice(Math.max(0, node.start - 55), node.end + 55)
              .slice(0, 210),
          };
          const index = pending.findIndex(
            ([prefix, api, context]) =>
              file.startsWith("app/dist/assets/" + prefix) &&
              feature === api &&
              item.context.includes(context),
          );
          if (index >= 0) {
            const [[, , , reason]] = pending.splice(index, 1);
            waived.push({ ...item, reason });
          } else if (
            node.callee.type === "MemberExpression" &&
            feature.includes(".") &&
            getText(node.callee.object).split(".").at(-1) !==
              feature.split(".")[0] &&
            feature !== "Element.checkVisibility"
          )
            review.push(item);
          else blocked.push(item);
        },
      });
      fullAncestor(
        parse(text, { ecmaVersion: "latest", sourceType: "module" }),
        (node, _, parents) => {
          if (node.type === "TemplateLiteral" && node.expressions.length === 0)
            node.value = node.quasis[0].value.cooked;
          if (!Object.hasOwn(visitors, node.type)) return;
          for (let i = 1; i < parents.length; i++)
            parents[i].parent = parents[i - 1];
          visitors[node.type](node);
        },
      );
    }
    if (!fallback)
      for (const item of waived.filter((row) => row.feature === "URL.canParse"))
        blocked.push({ ...item, reason: "Missing Mermaid URL fallback" });
    return {
      appFiles,
      pluginFiles,
      blocked,
      review,
      waived: waived.filter(
        (row) => fallback || row.feature !== "URL.canParse",
      ),
    };
  });
}
