import type { LocalDaemonPool } from "./core/local-daemon";
import type { PluginHandlerContext, PluginServerContext } from "@getpaseo/plugin/server";
import { ownHostId } from "./core/host-id.ts";
import { directRetitle, retitleAvailability } from "../shared/retitle-signal";

const CACHE_MS = 5_000;

/** The title plugin that answers Tree Sidebar's retitle signal, matched by install id or by where it came from. */
const TITLE_PLUGIN = "paseo-custom-title";

function mentionsTitlePlugin(id: string, entry: Record<string, unknown>): boolean {
  if (id === TITLE_PLUGIN) return true;
  return ["source", "path", "remote", "url"].some((key) => {
    const value = entry[key];
    return typeof value === "string" && value.includes(TITLE_PLUGIN);
  });
}

/**
 * Whether the daemon configuration runs a title plugin: plugins are switched on globally and an
 * entry for `paseo-custom-title` is not disabled. Enabled is not the same as running; the client
 * still confirms each request was picked up.
 */
export function titlePluginEnabled(config: unknown): boolean {
  if (!config || typeof config !== "object") return false;
  const { pluginsEnabled, plugins } = config as { pluginsEnabled?: unknown; plugins?: unknown };
  if (pluginsEnabled !== true || !plugins || typeof plugins !== "object") return false;
  return Object.entries(plugins as Record<string, unknown>).some(
    ([id, entry]) =>
      !!entry &&
      typeof entry === "object" &&
      (entry as { enabled?: unknown }).enabled !== false &&
      mentionsTitlePlugin(id, entry as Record<string, unknown>),
  );
}

export function registerRetitle(server: PluginServerContext, daemon?: LocalDaemonPool) {
  if (daemon) server.handle(directRetitle, async ({ hostId, workspaceId, agentId, chatOnly }, context) => {
    if (await ownHostId(context.paseo) !== hostId || (chatOnly && !agentId)) return { ok: false };
    const failed = (reason: "missing" | "empty" | "model" | "save" | "busy" | "plugin") => {
      console.warn("[tree-sidebar] AI rename failed", chatOnly ? "chat" : "workspace", reason);
      return { ok: false, reason };
    };
    try {
      return await daemon.onHost(hostId, async client => {
        if (!client.invokePluginRpc) return failed("plugin");
        const result = await client.invokePluginRpc(TITLE_PLUGIN,
          chatOnly ? "custom-title.suggest-chat" : "custom-title.retitle",
          { workspaceId, ...(agentId ? { agentId } : {}) }) as { title?: string; error?: string };
        if (result?.error || typeof result?.title !== "string" || !result.title.trim()) {
          const message = result?.error ?? "";
          if (/No conversation/i.test(message)) return failed("empty");
          if (/Chat unavailable|Workspace not found|directory is unavailable/i.test(message)) return failed("missing");
          if (/already in progress/i.test(message)) return failed("busy");
          return failed("model");
        }
        if (chatOnly && agentId) {
          try { await client.updateAgent(agentId, { name: result.title.trim() }); }
          catch { return failed("save"); }
        }
        return { ok: true };
      }, 120_000) ?? failed("missing");
    } catch { return failed("plugin"); }
  });
  let cached: { at: number; available: boolean } | null = null;
  async function available(paseo: PluginHandlerContext["paseo"] | undefined): Promise<boolean> {
    const now = Date.now();
    if (cached && now - cached.at < CACHE_MS) return cached.available;
    let result = false;
    try {
      const response = await paseo?.config.get();
      result = titlePluginEnabled(response?.config);
    } catch {
      result = false;
    }
    cached = { at: now, available: result };
    return result;
  }
  server.handle(retitleAvailability, async (_input, context) => ({
    hostId: await ownHostId(context?.paseo),
    available: await available(context?.paseo),
  }));
}
