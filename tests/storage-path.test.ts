import { describe, expect, test } from "bun:test";
import { join } from "node:path";

import { resolveOpenCodeMemoryDir } from "../src/storage-path";

describe("resolveOpenCodeMemoryDir", () => {
  test("returns OPENCODE_MEMORY_DIR when override is set", () => {
    // Given: an explicit OpenCode memory directory override.
    const overridePath = join("tmp", "custom-opencode-memory");

    // When: resolving the storage directory.
    const storagePath = resolveOpenCodeMemoryDir({
      env: { OPENCODE_MEMORY_DIR: overridePath },
      homeDir: join("home", "alice"),
    });

    // Then: the explicit override wins over all defaults.
    expect(storagePath).toBe(overridePath);
  });

  test("uses XDG_DATA_HOME for deterministic default storage", () => {
    // Given: no override and a supplied XDG data directory.
    const xdgDataHome = join("xdg", "data");

    // When: resolving the storage directory.
    const storagePath = resolveOpenCodeMemoryDir({
      env: { XDG_DATA_HOME: xdgDataHome },
      homeDir: join("home", "alice"),
    });

    // Then: OpenCode memory is stored under the OpenCode data directory.
    expect(storagePath).toBe(join(xdgDataHome, "opencode", "opencode-memory"));
  });

  test("falls back to home local share for deterministic default storage", () => {
    // Given: no override and no XDG data directory.
    const homeDir = join("home", "alice");

    // When: resolving the storage directory.
    const storagePath = resolveOpenCodeMemoryDir({ env: {}, homeDir });

    // Then: OpenCode memory is stored under home/.local/share/opencode.
    expect(storagePath).toBe(join(homeDir, ".local", "share", "opencode", "opencode-memory"));
  });
});
