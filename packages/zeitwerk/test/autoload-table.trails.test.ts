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

  beforeEach(async () => {
    setEnv("TRAILS_AUTOLOAD_TABLE", "1");
    loader = await newLoader({ setup: false });
  });
  afterEach(async () => {
    setEnv("TRAILS_AUTOLOAD_TABLE", previous);
    vi.restoreAllMocks();
    await teardown();
  });

  it("raises when the plugin is active and no table was registered", async () => {
    await withSetup(loader, [["user.ts", "export class User {}"]], {}, async () => {
      await expect(get(Object, "User")).rejects.toThrow(/no virtual:trails\/autoload table/);
    });
  });

  it("imports a file missing from the table by URL and logs once", async () => {
    const files: [string, string][] = [
      ["user.ts", "export class User {}"],
      ["post.ts", "export class Post {}"],
      ["tag.ts", "export class Tag {}"],
    ];
    const write = vi.spyOn(stderr, "write").mockImplementation(() => true);
    await withSetup(loader, files, {}, async () => {
      registerCompiledFiles(File.expandPath("."), {
        "tag.ts": () => import(File.expandPath("tag.ts")),
      });
      expect(await get(Object, "User")).toBeTruthy();
      expect(await get(Object, "Post")).toBeTruthy();
      expect(write).toHaveBeenCalledTimes(1);
      expect(String(write.mock.calls[0][0])).toMatch(/user\.ts is missing from the/);
    });
  });
});
