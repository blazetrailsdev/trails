import { describe, expect, it } from "vitest";
import { Paths } from "@blazetrails/ember-cli-trails/assets/paths";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Pathname } from "@blazetrails/ruby-compat/pathname";

describe("EmberCli::Assets::Paths", () => {
  describe("#package_json", () => {
    it("is a child of EmberCli::App#root_path", () => {
      const app = buildApp();
      const paths = new Paths(app);

      expect(paths.packageJson()).toEqual(app.rootPath().join("package.json"));
    });
  });

  describe("#assets", () => {
    it("is a child of EmberCli::App#dist_path", () => {
      const app = buildApp();
      const paths = new Paths(app);

      expect(paths.assets()).toEqual(app.distPath().join("assets"));
    });
  });

  describe("#asset_map", () => {
    it("globs the EmberCli::App#dist_path directory for an `asset_map.json`", () => {
      const app = buildApp();
      const paths = new Paths(app);
      const assetMap = app.distPath().join("assets", "assetMap-abc123.json");
      createFile(assetMap);

      expect(paths.assetMap()!.isExist()).toBeTruthy();
      expect(paths.assetMap()).toEqual(assetMap);
    });
  });

  function buildApp() {
    const rootPath = new Pathname(Dir.mktmpdir());
    const distPath = rootPath.join("dist");
    FileUtils.mkpath(distPath);

    return { rootPath: () => rootPath, distPath: () => distPath };
  }

  function createFile(path: Pathname): Pathname {
    FileUtils.mkpath(path.dirname());

    FileUtils.touch(path.toString());

    return path;
  }
});
