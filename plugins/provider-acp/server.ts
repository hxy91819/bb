import { enhancedAgents, enhancedBin } from "./src/enhanced.js";
import { registerUsageSource } from "./src/usage-source.js";
import type {
  BbPluginApi,
  PluginProviderDeclaration,
} from "@get-bb/plugin-sdk";
import type { AcpAgentProbe } from "@get-bb/plugin-sdk/provider-bridge/acp";
import { z } from "zod";
import { type AcpAgentDefinition } from "./src/agents.js";
import { resolveConfiguredAcpAgents } from "./src/configured-agents.js";
import { acpHostContract } from "./src/contract.js";
import { acpProviderDeclaration } from "./src/declaration.js";
import { applyAcpAgentProbe } from "./src/probe-capabilities.js";
import { registerAcpRegistry } from "./src/registry-service.js";
import {
  KNOWN_ACP_AGENTS,
  RESERVED_ACP_PROVIDER_IDS,
} from "./src/known-agents.js";

const CUSTOM_AGENTS_SETTING_DESCRIPTION =
  "A JSON array of ACP agents to add. Each entry needs id, displayName and command; see the guide for the optional fields.";

const REGISTRY_PROVIDER_IDS_OF_SHIPPED_AGENTS = ["acp-grok-build"];

async function externalProviderIds(bb: BbPluginApi) {
  const { plugins } = await bb.sdk.plugins.list();
  const ids = new Set<string>();
  if (
    !plugins.some((plugin) => plugin.id === "acp-extensions" && plugin.enabled)
  )
    return ids;
  for (const id of ["cursor", "dsh", "opencode", "omp", "grok", "hermes-agent"])
    ids.add("acp-" + id);
  try {
    const { values } = await bb.sdk.plugins.getSettings({
      pluginId: "acp-extensions",
    });
    const { agents } = resolveConfiguredAcpAgents({
      settingValue: z.string().parse(values.customAgents),
      reservedProviderIds: new Set(),
      shippedAgents: [],
    });
    for (const agent of agents) ids.add(agent.id);
  } catch (error) {
    bb.log.warn(
      "Could not read acp-extensions custom agents: " + String(error),
    );
  }
  return ids;
}

function probeKey(agent: AcpAgentDefinition) {
  const { command, args, env, cwd } = agent.launch;
  return JSON.stringify([agent.id, command, args, env, cwd, agent.fork]);
}

export default async function acpProvidersPlugin(
  bb: BbPluginApi,
): Promise<void> {
  registerUsageSource(bb);
  const bin = enhancedBin();
  const extras = bin ? enhancedAgents(bin) : [];
  const shippedAgents = [...KNOWN_ACP_AGENTS, ...extras];
  const host = bb.hosts.experimental_client({ contract: acpHostContract });
  const settings = bb.settings.define({
    preferBundledAgy: {
      type: "boolean",
      label: "Use bundled AGY for an existing AGY profile",
      description:
        "Use the bundled Full access adapter while retaining the custom command for switching back.",
      default: false,
    },
    customAgents: {
      type: "string",
      label: "Custom agents",
      description: bin
        ? CUSTOM_AGENTS_SETTING_DESCRIPTION +
          " Custom agy and cursor-sdk entries here or in acp-extensions take precedence. Remove the entry and restart BB to switch to the bundled adapter."
        : CUSTOM_AGENTS_SETTING_DESCRIPTION,
      experimental_multiline: true,
      experimental_schema: z.string().superRefine((value, context) => {
        const { warnings } = resolveConfiguredAcpAgents({
          settingValue: value,
          reservedProviderIds: RESERVED_ACP_PROVIDER_IDS,
          shippedAgents: KNOWN_ACP_AGENTS,
        });
        const errors = warnings.map((warning) => {
          if (warning.includes("not valid JSON")) {
            return "Custom agents must be valid JSON.";
          }
          if (warning.includes("must be a JSON array")) {
            return "Custom agents must be a JSON array.";
          }
          return warning.replace(/^ACP custom agent setting: /u, "");
        });
        if (errors.length > 0) {
          context.addIssue({ code: "custom", message: errors.join(" ") });
        }
      }),
      default: "",
    },
  });

  const external = await externalProviderIds(bb);
  registerAcpRegistry({
    bb,
    readCustomAgents: async () => (await settings.get()).customAgents,
    writeCustomAgents: async (value) => {
      await settings.experimental_set({ customAgents: value });
    },
    reservedProviderIds: new Set([
      ...external,
      ...shippedAgents.map((agent) => agent.id),
      ...REGISTRY_PROVIDER_IDS_OF_SHIPPED_AGENTS,
    ]),
  });

  const registered = new Map<string, { key: string; dispose(): void }>();

  const probes = new Map<string, Map<string, AcpAgentProbe | null>>();
  let agents = new Map<string, AcpAgentDefinition>();

  function desiredAgents() {
    return [...agents.values()].map((agent) => {
      const key = probeKey(agent);
      let result = agent;
      for (const byLaunch of probes.values()) {
        const probe = byLaunch.get(key);
        if (!probe?.reachable) continue;
        const next = applyAcpAgentProbe(agent, probe)?.agent ?? agent;
        if (agent.fork === undefined) {
          if (next.fork === "checkpoint") return next;
          if (next.fork === "tip") result = next;
        } else {
          if (next.fork === "none") return next;
          if (next.fork === "tip") result = next;
        }
      }
      return result;
    });
  }

  function register(declaration: PluginProviderDeclaration): void {
    try {
      const { dispose } = bb.providers.register(declaration);
      registered.set(declaration.id, {
        key: JSON.stringify(declaration),
        dispose,
      });
    } catch (error) {
      bb.log.error(
        `Could not register ACP provider "${declaration.id}": ${String(error)}`,
      );
    }
  }

  function reconcile(agents: readonly AcpAgentDefinition[]): void {
    const desired = new Map(
      agents.map((agent) => [agent.id, acpProviderDeclaration(agent)]),
    );
    for (const [id, entry] of [...registered]) {
      const next = desired.get(id);
      if (next !== undefined && JSON.stringify(next) === entry.key) {
        continue;
      }
      entry.dispose();
      registered.delete(id);
    }
    for (const [id, declaration] of desired) {
      if (registered.has(id)) {
        continue;
      }
      register(declaration);
    }
  }

  type Settings = Awaited<ReturnType<typeof settings.get>>;
  function resolveAndReconcile({
    customAgents: settingValue,
    preferBundledAgy,
  }: Settings): void {
    const resolved = resolveConfiguredAcpAgents({
      settingValue,
      reservedProviderIds: RESERVED_ACP_PROVIDER_IDS,
      shippedAgents: KNOWN_ACP_AGENTS,
    });
    for (const warning of resolved.warnings) {
      bb.log.warn(warning);
    }
    agents = new Map(shippedAgents.map((agent) => [agent.id, agent]));
    for (const agent of resolved.agents) {
      const bundled = agents.get(agent.id);
      agents.set(
        agent.id,
        preferBundledAgy && bundled?.enhanced === "agy"
          ? {
              ...bundled,
              displayName: agent.displayName,
              icon: agent.icon,
              iconTint: agent.iconTint,
              launch: {
                ...bundled.launch,
                displayName: agent.displayName,
                env: agent.launch.env,
                ...(agent.launch.cwd ? { cwd: agent.launch.cwd } : {}),
                nativeSkillRoots:
                  agent.launch.nativeSkillRoots ??
                  bundled.launch.nativeSkillRoots,
              },
            }
          : agent,
      );
    }
    for (const id of external) agents.delete(id);
    const keys = new Set([...agents.values()].map(probeKey));
    for (const byLaunch of probes.values())
      for (const key of byLaunch.keys())
        if (!keys.has(key)) byLaunch.delete(key);
    reconcile(desiredAgents());
    if (resolved.agents.length > 0) {
      bb.log.info(
        `Registered ${resolved.agents.length} configured ACP agent(s).`,
      );
    }
  }

  let pending: Promise<void> = Promise.resolve();
  function queueReconcile(settingValue: Settings): Promise<void> {
    pending = pending
      .catch(() => undefined)
      .then(() => resolveAndReconcile(settingValue));
    return pending;
  }

  async function probeAgent(
    agent: AcpAgentDefinition,
    hostId: string,
    signal: AbortSignal,
  ): Promise<void> {
    const key = probeKey(agent);
    const byLaunch =
      probes.get(hostId) ?? new Map<string, AcpAgentProbe | null>();
    if (signal.aborted || byLaunch.has(key) || agents.get(agent.id) !== agent)
      return;
    probes.set(hostId, byLaunch);
    byLaunch.set(key, null);
    let probe: AcpAgentProbe;
    try {
      probe = await host.call(
        "probeAgent",
        {
          command: agent.launch.command,
          args: agent.launch.args,
          env: agent.launch.env,
          ...(agent.launch.cwd ? { cwd: agent.launch.cwd } : {}),
        },
        { hostId, signal },
      );
    } catch (error) {
      bb.log.debug(
        `Could not probe ${agent.id} on host ${hostId}: ${String(error)}`,
      );
      return;
    }
    if (signal.aborted || !byLaunch.has(key)) return;
    byLaunch.set(key, probe);
    reconcile(desiredAgents());
  }

  const initial = await settings.get();
  await queueReconcile(initial);
  settings.onChange((next) => {
    void queueReconcile(next).catch((error: unknown) => {
      bb.log.error(
        `Could not re-register the configured ACP agents: ${String(error)}`,
      );
    });
  });

  const probeAbort = new AbortController();

  bb.events.on("thread.active", async ({ thread }) => {
    const shipped = agents.get(thread.providerId);
    if (
      shipped === undefined ||
      thread.environmentId === null ||
      shipped.fork === "none"
    ) {
      return;
    }
    let hostId: string;
    try {
      ({ hostId } = await bb.sdk.environments.get({
        environmentId: thread.environmentId,
      }));
    } catch (error) {
      bb.log.debug(
        `Could not resolve the host of thread ${thread.id} to probe ${shipped.id}: ${String(error)}`,
      );
      return;
    }
    await probeAgent(shipped, hostId, probeAbort.signal);
  });
  bb.events.on("experimental_host.deleted", ({ host: deleted }) => {
    probes.delete(deleted.id);
    reconcile(desiredAgents());
  });

  bb.onDispose(() => {
    probeAbort.abort();
    for (const [, entry] of registered) {
      entry.dispose();
    }
    registered.clear();
  });
}
