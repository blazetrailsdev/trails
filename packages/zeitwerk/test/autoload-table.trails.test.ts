import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { File } from "@blazetrails/ruby-compat";
import { registerCompiledFiles } from "@blazetrails/ruby-compat/load";
import { env, setEnv, stderr } from "@blazetrails/ruby-compat/process-adapter";
import type { Loader } from "../lib/loader.js";
import "../lib/core-ext/kernel.js";
import { get, newLoader, teardown, withSetup } from "./support/loader-test.js";

describe("the virtual:trails/autoload table", () => {
  let loader: Loader;
  const previous = env.TRAILS_AUTOLOAD_TABLE;
  const dirs = ["app/models", "engine"];

  beforeEach(async () => {
    loader = await newLoader({ setup: false });
  });
  afterEach(async () => {
    setEnv("TRAILS_AUTOLOAD_TABLE", previous);
    vi.restoreAllMocks();
    await teardown();
  });

  it("raises when the plugin is active and no table was registered", async () => {
    const files: [string, string][] = [
      ["app/config/environment.ts", "export {};"],
      ["app/models/user.ts", "export class User {}"],
    ];
    await withSetup(loader, files, { dirs: ["app/models"] }, async () => {
      setEnv("TRAILS_AUTOLOAD_TABLE", File.expandPath("app"));
      await expect(get(Object, "User")).rejects.toThrow(/no virtual:trails\/autoload table/);
    });
  });

  it("imports a file missing from the table by URL and logs once", async () => {
    const files: [string, string][] = [
      ["app/config/environment.ts", "export {};"],
      ["app/models/user.ts", "export class User {}"],
      ["app/models/post.ts", "export class Post {}"],
      ["app/models/tag.ts", "export class Tag {}"],
      ["engine/note.ts", "export class Note {}"],
    ];
    const write = vi.spyOn(stderr, "write").mockImplementation(() => true);
    await withSetup(loader, files, { dirs }, async () => {
      setEnv("TRAILS_AUTOLOAD_TABLE", File.expandPath("app"));
      registerCompiledFiles(File.expandPath("app"), {
        "models/tag.ts": () => import(File.expandPath("app/models/tag.ts")),
      });
      expect(await get(Object, "Note")).toBeTruthy();
      expect(write).not.toHaveBeenCalled();
      expect(await get(Object, "User")).toBeTruthy();
      expect(await get(Object, "Post")).toBeTruthy();
      expect(write).toHaveBeenCalledTimes(1);
      expect(String(write.mock.calls[0][0])).toMatch(/user\.ts is missing from the/);
    });
  });

  it("raises for a root with no config/environment", async () => {
    const files: [string, string][] = [["app/models/user.ts", "export class User {}"]];
    await withSetup(loader, files, { dirs: ["app/models"] }, async () => {
      setEnv("TRAILS_AUTOLOAD_TABLE", File.expandPath("app"));
      await expect(get(Object, "User")).rejects.toThrow(/no virtual:trails\/autoload table/);
    });
  });

  it("ignores a marker a process outside a vitest worker inherited", async () => {
    const files: [string, string][] = [["app/models/user.ts", "export class User {}"]];
    const globals = globalThis as { __vitest_worker__?: unknown };
    const worker = Object.getOwnPropertyDescriptor(globals, "__vitest_worker__")!;
    await withSetup(loader, files, { dirs: ["app/models"] }, async () => {
      setEnv("TRAILS_AUTOLOAD_TABLE", File.expandPath("app"));
      let user: Promise<never>;
      delete globals.__vitest_worker__;
      try {
        user = get(Object, "User");
      } finally {
        Object.defineProperty(globals, "__vitest_worker__", worker);
      }
      expect(await user).toBeTruthy();
    });
  });

  it("reads the root a Vite dev server resolved when no worker env is set", async () => {
    const key = Symbol.for("@blazetrails/vite-plugin-trails:autoload-root");
    const seat = globalThis as Record<symbol, string | undefined>;
    const files: [string, string][] = [
      ["app/config/environment.ts", "export {};"],
      ["app/models/user.ts", "export class User {}"],
    ];
    setEnv("TRAILS_AUTOLOAD_TABLE", undefined);
    try {
      await withSetup(loader, files, { dirs: ["app/models"] }, async () => {
        seat[key] = File.expandPath("app");
        await expect(get(Object, "User")).rejects.toThrow(/no virtual:trails\/autoload table/);
      });
    } finally {
      delete seat[key];
    }
  });
});
