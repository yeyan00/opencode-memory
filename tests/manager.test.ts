import { describe, expect, test } from "bun:test";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";

import { MemoryManager } from "../src/manager";
import { LocalMemoryStore } from "../src/store/local-store";
import type { ModelResolution } from "../src/types";

const unavailableModel = (): Promise<ModelResolution> =>
  Promise.resolve({ kind: "unavailable", reason: "no model" });

async function withManager<T>(run: (manager: MemoryManager) => Promise<T>): Promise<T> {
  const storagePath = join(import.meta.dir, ".tmp", crypto.randomUUID());
  try {
    return await run(new MemoryManager({ modelResolver: unavailableModel, store: new LocalMemoryStore({ storagePath }) }));
  } finally {
    await rm(storagePath, { recursive: true, force: true });
  }
}

describe("MemoryManager", () => {
  test("default store uses durable OpenCode memory directory", async () => {
    // Given: a deterministic OpenCode memory override for the default store.
    const storagePath = join(import.meta.dir, ".tmp", "manager-default-store");
    await rm(storagePath, { recursive: true, force: true });
    await mkdir(storagePath, { recursive: true });
    const previousOverride = process.env["OPENCODE_MEMORY_DIR"];
    process.env["OPENCODE_MEMORY_DIR"] = storagePath;

    try {
      const manager = new MemoryManager({ modelResolver: unavailableModel });

      // When: memory is added without injecting a custom store.
      await manager.addMemory({ content: "Persist default manager storage", scope: "project" });

      // Then: a second default manager reads the same durable file.
      const reloadedManager = new MemoryManager({ modelResolver: unavailableModel });
      expect((await reloadedManager.listMemories({ scope: "project" })).map((memory) => memory.content)).toEqual([
        "Persist default manager storage",
      ]);
    } finally {
      if (previousOverride === undefined) {
        delete process.env["OPENCODE_MEMORY_DIR"];
      } else {
        process.env["OPENCODE_MEMORY_DIR"] = previousOverride;
      }
      await rm(storagePath, { recursive: true, force: true });
    }
  });

  test("addMemory stores project memory", async () => {
    await withManager(async (manager) => {
      const added = await manager.addMemory({ content: "Use bun test for this project", scope: "project" });

      expect(added.scope).toEqual({ kind: "project", projectId: "default" });
      expect(added.content).toBe("Use bun test for this project");
    });
  });

  test("searchMemory returns matching local memories", async () => {
    await withManager(async (manager) => {
      await manager.addMemory({ content: "Prefer split Markdown memory storage", scope: "project" });
      await manager.addMemory({ content: "Unrelated note", scope: "project" });

      const results = await manager.searchMemory({ query: "Markdown storage", scope: "project" });

      expect(results.map((memory) => memory.content)).toEqual(["Prefer split Markdown memory storage"]);
    });
  });

  test("onChatMessage records latest prompt without mutating output", async () => {
    await withManager(async (manager) => {
      const output = { message: "unchanged" };

      const transformed = await manager.onChatMessage(
        { sessionID: "session-1", prompt: "Remember local preferences" },
        output,
      );

      expect(transformed).toBe(output);
      expect(manager.getLatestPrompt("session-1")).toBe("Remember local preferences");
    });
  });

  test("onSystemTransform injects cached block and reuses it without refresh", async () => {
    await withManager(async (manager) => {
      await manager.addMemory({ content: "Always mention local-only memory", scope: "project" });
      const firstOutput = await manager.onSystemTransform(
        { sessionID: "session-1", refresh: true },
        { system: "Base system" },
      );

      await manager.addMemory({ content: "New memory should wait for refresh", scope: "project" });
      const secondOutput = await manager.onSystemTransform(
        { sessionID: "session-1" },
        { system: "Base system" },
      );

      expect(firstOutput.system).toContain("Always mention local-only memory");
      expect(secondOutput.system).toBe(firstOutput.system);
      expect(secondOutput.system).not.toContain("New memory should wait for refresh");
    });
  });

  test("onSessionIdle skips missing extractor fail-open", async () => {
    const storagePath = join(import.meta.dir, ".tmp", crypto.randomUUID());
    let attempts = 0;
    const manager = new MemoryManager({
      modelResolver: () => {
        attempts += 1;
        return Promise.resolve({ kind: "unavailable", reason: "missing" });
      },
      store: new LocalMemoryStore({ storagePath }),
    });

    try {
      manager.onSessionIdle("session-1");
      await manager.drain(200);

      expect(attempts).toBe(0);
      expect(await manager.listMemories({ scope: "session" })).toEqual([]);
    } finally {
      await rm(storagePath, { recursive: true, force: true });
    }
  });
});
