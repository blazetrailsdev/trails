import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { File, Kernel, TopLevel, rbFLoad } from "@blazetrails/ruby-compat";
import type { Loader } from "../lib/loader.js";
import "../lib/core-ext/kernel.js";
import { get, newLoader, teardown, withLoadPath, withSetup } from "./support/loader-test.js";

describe("Kernel#require through $LOAD_PATH", () => {
  let loader: Loader;

  beforeEach(async () => {
    loader = await newLoader({ setup: false });
  });
  afterEach(async () => {
    await teardown();
  });

  it("runs the managing loader's on_load callbacks once for a feature found in $LOAD_PATH", async () => {
    const files: [string, string][] = [["user.ts", "export class User {}"]];
    const loaded: string[] = [];
    loader.onLoad("User", () => loaded.push("User"));
    await withSetup(loader, files, {}, async () => {
      await withLoadPath(".", async () => {
        expect(await Kernel.require("user")).toBe(true);
        expect(loaded).toEqual(["User"]);
        expect(await Kernel.require("user")).toBe(false);
        expect(loaded).toEqual(["User"]);
      });
    });
  });

  it("seats a required managed file's constant in its namespace, not in Object", async () => {
    const files: [string, string][] = [
      ["user.ts", "export class User {}"],
      ["admin/user.ts", "export class User {}"],
    ];
    await withSetup(loader, files, {}, async () => {
      const admin = (await get(Object, "Admin")) as { User?: unknown };
      expect(await Kernel.require(File.expandPath("admin/user.ts"))).toBe(true);
      expect(admin.User).toBeTruthy();
      expect(Object.hasOwn(TopLevel, "User")).toBe(false);
      expect(await Kernel.require(File.expandPath("admin/user.ts"))).toBe(false);
      expect(await get(Object, "User")).not.toBe(admin.User);
    });
  });

  it("Kernel#load evaluates a managed file on every call", async () => {
    const counter = globalThis as { $userLoads?: number };
    counter.$userLoads = 0;
    const files: [string, string][] = [
      ["user.ts", "globalThis.$userLoads += 1;\nexport class User {}"],
    ];
    await withSetup(loader, files, {}, async () => {
      await rbFLoad(File.expandPath("user.ts"));
      await rbFLoad(File.expandPath("user.ts"));
      expect(counter.$userLoads).toBe(2);
    });
    delete counter.$userLoads;
  });
});
