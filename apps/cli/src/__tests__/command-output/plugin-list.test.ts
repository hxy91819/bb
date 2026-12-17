import { describe, expect, it, vi } from "vitest";
import {
  collectLogPayloads,
  runCommand,
  setupCommandOutputTestEnvironment,
  type CommandRegistrar,
} from "../helpers/command-output-harness.js";
import { registerPluginCommands } from "../../commands/plugin.js";

function makePlugin(overrides: {
  id: string;
  providerIds?: string[];
  rootDir?: string;
  provenance?: "builtin" | "direct" | "catalog";
}) {
  return {
    id: overrides.id,
    source: `path:${overrides.rootDir ?? `/plugins/${overrides.id}`}`,
    rootDir: overrides.rootDir ?? `/plugins/${overrides.id}`,
    version: "1.2.3",
    provenance: overrides.provenance ?? "direct",
    publisherLabel: null,
    isOrphanedBuiltin: false,
    offeredBy: null,
    sourceDisplay: `path · ${overrides.rootDir ?? `/plugins/${overrides.id}`}`,
    sourceNotice: null,
    updateState: {},
    enabled: true,
    description: null,
    name: null,
    icon: null,
    iconUrl: null,
    status: "running",
    statusDetail: null,
    handlerStats: { count: 0, totalMs: 0, maxMs: 0, errorCount: 0 },
    services: [],
    schedules: [],
    cliCommand: null,
    hasSettings: false,
    app: { hasApp: false, bundle: null },
    logoUrl: null,
    logoDarkUrl: null,
    providerIds: overrides.providerIds ?? [],
    icons: {},
  };
}

describe("bb plugin list and show", () => {
  setupCommandOutputTestEnvironment();

  const register: CommandRegistrar = (program) =>
    registerPluginCommands(program, () => "http://server");

  const plugins = [
    makePlugin({
      id: "provider-acp",
      providerIds: ["acp-agy", "acp-opencode"],
      rootDir: "/opt/bb/plugins/provider-acp",
      provenance: "builtin",
    }),
    makePlugin({
      id: "usage",
      providerIds: [],
      rootDir: "/data/code/bb-plugin-usage",
    }),
  ];

  it("filters bb plugin list by --provider and --id in text and json modes", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ plugins }));

    await runCommand(["plugin", "list", "--provider", "acp-agy"], register);

    const lines = collectLogPayloads(vi.mocked(console.log));
    expect(lines).toContain("provider-acp@1.2.3  running");
    expect(lines).toContain("  providers: acp-agy, acp-opencode");
    expect(lines.join("\n")).not.toContain("usage@1.2.3");

    vi.mocked(console.log).mockClear();
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ plugins }));

    await runCommand(["plugin", "list", "--id", "usage", "--json"], register);
    const parsed = JSON.parse(
      collectLogPayloads(vi.mocked(console.log)).join(""),
    );
    expect(parsed.plugins.map((entry: { id: string }) => entry.id)).toEqual([
      "usage",
    ]);
  });

  it("prints one plugin with root path in bb plugin show and fails when missing", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ plugins }));

    await runCommand(["plugin", "show", "provider-acp"], register);

    const lines = collectLogPayloads(vi.mocked(console.log));
    expect(lines).toContain("provider-acp@1.2.3  running");
    expect(lines).toContain("  providers: acp-agy, acp-opencode");
    expect(lines).toContain("  root: /opt/bb/plugins/provider-acp");

    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ plugins }));

    await expect(
      runCommand(["plugin", "show", "nonexistent"], register),
    ).rejects.toThrow("process.exit:1");
    expect(console.error).toHaveBeenCalledWith(
      'Error: Plugin "nonexistent" is not installed.',
    );
  });
});
