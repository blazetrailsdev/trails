import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { AssetMap } from "@blazetrails/ember-cli-trails/assets/asset-map";
import { BuildError } from "@blazetrails/ember-cli-trails/assets/errors";

describe("EmberCli::Assets::AssetMap", () => {
  describe("#javascripts", () => {
    it("includes the most recent javascript build artifacts", async () => {
      const assetMap = {
        assets: {
          "not-a-match": null,
          "bar.js": "bar-abc123.js",
          "vendor.js": "vendor-abc123.js",
        },
        prepend: "foo/",
      };
      const indexHtml = buildIndexHtml(`
        <html>
          <head>
            <script src="bar-abc123.js"></script>
            <script src="vendor-abc123.js"></script>
          </head>
        </html>
      `);
      const assets = buildAssets({ name: "bar", assetMap, indexHtml });

      const javascripts = await assets.javascripts();

      expect(javascripts).toContainExactly("foo/bar-abc123.js", "foo/vendor-abc123.js");
    });

    it("passes scripts hosted outside the build through untouched", async () => {
      const assetMap = {
        assets: {
          "bar.js": "bar-abc123.js",
        },
        prepend: "foo/",
      };
      const indexHtml = buildIndexHtml(`
        <html>
          <head>
            <script src="https://cdn.example.com/analytics.js"></script>
            <script src="//cdn.example.com/protocol-relative.js"></script>
            <script src="bar-abc123.js"></script>
          </head>
        </html>
      `);
      const assets = buildAssets({ name: "bar", assetMap, indexHtml });

      const javascripts = await assets.javascripts();

      expect(javascripts).toContainExactly(
        "https://cdn.example.com/analytics.js",
        "//cdn.example.com/protocol-relative.js",
        "foo/bar-abc123.js",
      );
    });

    it("ignores scripts without a `src`", async () => {
      const assetMap = {
        assets: {
          "bar.js": "bar-abc123.js",
        },
        prepend: "foo/",
      };
      const indexHtml = buildIndexHtml(`
        <html>
          <head>
            <script>window.EmberENV = {};</script>
            <script src="bar-abc123.js"></script>
          </head>
        </html>
      `);
      const assets = buildAssets({ name: "bar", assetMap, indexHtml });

      const javascripts = await assets.javascripts();

      expect(javascripts).toContainExactly("foo/bar-abc123.js");
    });

    describe("when the asset_map is empty", () => {
      it("raises a BuildError", async () => {
        const assets = buildAssets({ assetMap: {}, name: "bar", indexHtml: buildIndexHtml("") });

        await expectToRaiseBuildError(assets.javascripts());
      });
    });
  });

  describe("#stylesheets", () => {
    it("includes the most recent stylesheet build artifacts", async () => {
      const assetMap = {
        assets: {
          "not-a-match": null,
          "bar.css": "bar-abc123.css",
          "vendor.css": "vendor-abc123.css",
        },
        prepend: "foo/",
      };
      const indexHtml = buildIndexHtml(`
        <html>
          <head>
            <link rel="stylesheet" href="bar-abc123.css"></link>
            <link rel="stylesheet" href="vendor-abc123.css"></link>
          </head>
        </html>
      `);
      const assets = buildAssets({ name: "bar", assetMap, indexHtml });

      const stylesheets = await assets.stylesheets();

      expect(stylesheets).toContainExactly("foo/bar-abc123.css", "foo/vendor-abc123.css");
    });

    it("passes stylesheets hosted outside the build through untouched", async () => {
      const assetMap = {
        assets: {
          "bar.css": "bar-abc123.css",
        },
        prepend: "foo/",
      };
      const indexHtml = buildIndexHtml(`
        <html>
          <head>
            <link rel="stylesheet" href="https://fonts.example.com/css?family=Bar"></link>
            <link rel="stylesheet" href="//fonts.example.com/protocol-relative.css"></link>
            <link rel="stylesheet" href="bar-abc123.css"></link>
          </head>
        </html>
      `);
      const assets = buildAssets({ name: "bar", assetMap, indexHtml });

      const stylesheets = await assets.stylesheets();

      expect(stylesheets).toContainExactly(
        "https://fonts.example.com/css?family=Bar",
        "//fonts.example.com/protocol-relative.css",
        "foo/bar-abc123.css",
      );
    });

    it("includes the stylesheets nested in the build", async () => {
      const assetMap = {
        assets: {
          "bar.css": "bar-abc123.css",
          "font-awesome/css/font-awesome.min.css": "font-awesome/css/font-awesome.min.css",
        },
        prepend: "foo/",
      };
      const indexHtml = buildIndexHtml(`
        <html>
          <head>
            <link rel="stylesheet" href="assets/font-awesome/css/font-awesome.min.css"></link>
            <link rel="stylesheet" href="bar-abc123.css"></link>
          </head>
        </html>
      `);
      const assets = buildAssets({ name: "bar", assetMap, indexHtml });

      const stylesheets = await assets.stylesheets();

      expect(stylesheets).toContainExactly(
        "foo/font-awesome/css/font-awesome.min.css",
        "foo/bar-abc123.css",
      );
    });

    it("resolves the stylesheets referenced through a `rootURL`", async () => {
      const assetMap = {
        assets: {
          "bar.css": "bar-abc123.css",
          "font-awesome/css/font-awesome.min.css": "font-awesome/css/font-awesome.min.css",
        },
        prepend: "foo/",
      };
      const indexHtml = buildIndexHtml(`
        <html>
          <head>
            <link rel="stylesheet" href="/my-app/assets/font-awesome/css/font-awesome.min.css"></link>
            <link rel="stylesheet" href="/my-app/assets/bar-abc123.css"></link>
          </head>
        </html>
      `);
      const assets = buildAssets({ name: "bar", assetMap, indexHtml });

      const stylesheets = await assets.stylesheets();

      expect(stylesheets).toContainExactly(
        "foo/font-awesome/css/font-awesome.min.css",
        "foo/bar-abc123.css",
      );
    });

    it("prefers the asset whose path matches over one that only shares its basename", async () => {
      const assetMap = {
        assets: {
          "app.css": "app.css",
          "font-awesome/css/app.css": "font-awesome/css/app.css",
        },
        prepend: "foo/",
      };
      const indexHtml = buildIndexHtml(`
        <html>
          <head>
            <link rel="stylesheet" href="assets/font-awesome/css/app.css"></link>
          </head>
        </html>
      `);
      const assets = buildAssets({ name: "bar", assetMap, indexHtml });

      const stylesheets = await assets.stylesheets();

      expect(stylesheets).toEqual(["foo/font-awesome/css/app.css"]);
    });

    describe("when the asset_map is empty", () => {
      it("raises a BuildError", async () => {
        const assets = buildAssets({ assetMap: {}, name: "bar", indexHtml: buildIndexHtml("") });

        await expectToRaiseBuildError(assets.stylesheets());
      });
    });
  });

  async function expectToRaiseBuildError(assets: Promise<string[]>): Promise<void> {
    await expect(assets).rejects.toThrow(BuildError);
  }

  function buildIndexHtml(html: string): { read(): string } {
    return { read: () => html };
  }

  function buildAssets(options: {
    name: string;
    assetMap: object;
    indexHtml: { read(): string };
  }): AssetMap {
    return new AssetMap(options);
  }
});
