import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { PI_SETTINGS, piProviderDeclaration } from "./src/declaration.js";

export default function plugin(bb: BbPluginApi): void {
  bb.settings.define(PI_SETTINGS);
  const registered = bb.providers.register(piProviderDeclaration());
  bb.onDispose(() => {
    registered.dispose();
  });
}
