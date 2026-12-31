import { File } from "@blazetrails/ruby-compat";
import { afterEach, describe, expect, it } from "vitest";
import { Registry } from "../lib/registry.js";
import { teardown, withFiles } from "./support/loader-test.js";

describe("Zeitwerk::Registry.loaderForPackage", () => {
  afterEach(teardown);

  it("builds one Loader per package.json, tagged and rooted from it", async () => {
    const files: [string, string][] = [
      ["my_package/package.json", '{ "name": "@scope/my_package" }'],
      ["my_package/src/foo.ts", "export class Foo {}"],
    ];
    await withFiles(files, async () => {
      const options = { namespace: Object };
      const loader = await Registry.loaderForPackage("my_package/package.json", options);

      expect(loader.tag).toEqual("my_package");
      expect(loader.dirs()).toEqual([File.expandPath("my_package/src")]);
      expect(await Registry.loaderForPackage("my_package/package.json", options)).toBe(loader);
    });
  });

  it("tags the Loader of a package.json without a name from its directory", async () => {
    const files: [string, string][] = [
      ["my_package/package.json", '{ "private": true }'],
      ["my_package/lib/foo.ts", "export class Foo {}"],
    ];
    await withFiles(files, async () => {
      const loader = await Registry.loaderForPackage("my_package/package.json", {
        namespace: Object,
      });

      expect(loader.tag).toEqual("my_package");
      expect(loader.dirs()).toEqual([File.expandPath("my_package/lib")]);
    });
  });

  it("answers concurrent first calls with one Loader", async () => {
    const files: [string, string][] = [
      ["my_package/package.json", '{ "name": "my_package" }'],
      ["my_package/src/foo.ts", "export class Foo {}"],
    ];
    await withFiles(files, async () => {
      const options = { namespace: Object };
      const [first, second] = await Promise.all([
        Registry.loaderForPackage("my_package/package.json", options),
        Registry.loaderForPackage("my_package/package.json", options),
      ]);

      expect(first).toBe(second);
      expect([...Registry.loaders]).toEqual([first]);
    });
  });
});
