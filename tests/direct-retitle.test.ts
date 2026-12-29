import test from "node:test";
import assert from "node:assert/strict";
import { registerRetitle } from "../server/retitle";
import { directRetitle } from "../shared/retitle-signal";

test("chat suggestion renames only the selected chat and never falls back to workspace", async () => {
  const calls: unknown[] = [];
  let handler: any;
  const client = {
    invokePluginRpc: async (...args: unknown[]) => { calls.push(args); return { title: "Test" }; },
    updateAgent: async (...args: unknown[]) => { calls.push(args); },
  };
  registerRetitle({ handle(key: unknown, fn: unknown) { if (key === directRetitle) handler = fn; } } as any,
    { onHost: (_: string, fn: any) => fn(client) } as any);
  const context = { paseo: { hosts: { list: async () => ({ self: { serverId: "host" } }) } } };
  const input = { hostId: "host", workspaceId: "w", agentId: "a", chatOnly: true };
  assert.deepEqual(await handler(input, context), { ok: true });
  assert.deepEqual(calls, [["paseo-custom-title", "custom-title.suggest-chat", {workspaceId:"w",agentId:"a"}], ["a",{name:"Test"}]]);
  assert.deepEqual(await handler({...input, agentId:null}, context), { ok:false });
  assert.equal(calls.length, 2);
});
