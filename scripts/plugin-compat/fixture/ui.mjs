import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createElement } from "react";
const dom = new JSDOM("<body></body>", { url: "http://localhost" });
for (const key of [
  "window",
  "document",
  "HTMLElement",
  "MutationObserver",
  "navigator",
])
  Object.defineProperty(globalThis, key, {
    value: dom.window[key],
    configurable: true,
  });
globalThis.__bbPluginRuntime = {
  reactDom: await import("react-dom"),
  jsxRuntime: await import("react/jsx-runtime"),
};
const { loadPluginApp } = await import("@get-bb/plugin-sdk/testing/app");
const { render } = await import("@testing-library/react");
const { fileOpeners } = await loadPluginApp(() => import(process.argv[2]));
assert.equal(fileOpeners.length, 1);
const view = render(
  createElement(fileOpeners[0].component, {
    Original: () => createElement("main", null, "Native preview"),
  }),
);
assert.equal(view.getByRole("main").textContent, "Native preview");
assert.equal(view.queryByRole("button", { name: "Download" }), null);
view.unmount();
const { composerCustomizations } = await loadPluginApp(
  () => import(process.argv[3]),
);
const [clear] = composerCustomizations[0].plusMenu;
assert.equal(clear.id, "clear-all");
assert.equal(clear.disabled({ isEmpty: true }), true);
const edits = [];
await clear.run({ composer: { replace: (draft) => edits.push(draft) } });
assert.deepEqual(edits, [{ text: "", mentions: [], attachments: [] }]);
dom.window.close();
