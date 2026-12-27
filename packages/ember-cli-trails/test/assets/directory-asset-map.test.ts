import { describe, expect, it } from "vitest";
import { DirectoryAssetMap } from "@blazetrails/ember-cli-trails/assets/directory-asset-map";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Pathname } from "@blazetrails/ruby-compat/pathname";

describe("EmberCli::Assets::DirectoryAssetMap", () => {
  describe("#to_h", () => {
    it("represents the directory", async () => {
      const directory = new Pathname(Dir.mktmpdir());
      createFile(directory, "first");
      createFile(directory, "second");
      createFile(directory, "third");

      const directoryManifest = await buildDirectoryAssetMap(directory).toH();

      expect(directoryManifest["prepend"]).toBe("assets/");
      expect(directoryManifest["assets"]).toMatchObject({
        first: "first",
        second: "second",
        third: "third",
      });
    });

    it("represents the files nested in the directory by their path within it", async () => {
      const directory = new Pathname(Dir.mktmpdir());
      createFile(directory, "font-awesome/css/font-awesome.min.css");

      const directoryManifest = await buildDirectoryAssetMap(directory).toH();

      expect(directoryManifest["assets"]).toMatchObject({
        "font-awesome/css/font-awesome.min.css": "font-awesome/css/font-awesome.min.css",
      });
    });
  });

  function buildDirectoryAssetMap(directory: Pathname): DirectoryAssetMap {
    return new DirectoryAssetMap(directory);
  }

  function createFile(directory: Pathname, name: string): void {
    const path = directory.join(name);

    FileUtils.mkdirP(path.dirname().toString());
    FileUtils.touch(path.toString());
  }
});
