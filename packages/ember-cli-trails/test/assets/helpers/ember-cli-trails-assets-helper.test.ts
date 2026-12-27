import "../../trails-helper.js";
import { describe, expect, it, vi } from "vitest";
import { stripHeredoc, type SafeBuffer } from "@blazetrails/activesupport";
import { Base as ActionViewBase } from "@blazetrails/actionview";
import { EmberCli } from "@blazetrails/ember-cli-trails";
import { NotSupportedError } from "@blazetrails/ember-cli-trails/assets";
import { EmberCliTrailsAssetsHelper } from "@blazetrails/ember-cli-trails/assets/app/helpers/ember-cli-trails-assets-helper";
import { Lookup } from "@blazetrails/ember-cli-trails/assets/lookup";
import { Paths } from "@blazetrails/ember-cli-trails/assets/paths";

describe("EmberCliTrailsAssetsHelper", () => {
  const helper = Object.assign(
    Object.create(ActionViewBase.prototype) as object,
    EmberCliTrailsAssetsHelper,
  ) as unknown as {
    includeEmberScriptTags(name: string, options?: { prepend?: string }): Promise<SafeBuffer>;
    includeEmberStylesheetTags(name: string, options?: { prepend?: string }): Promise<SafeBuffer>;
  };

  describe("#include_ember_script_tags", () => {
    describe("when the application is served by Vite's development server", () => {
      it("emits the startup tags with root-relative URLs rewritten onto the server", async () => {
        const indexHtml = stripHeredoc(`
          <html>
            <head>
              <script type="module" src="/@vite/client"></script>
              <meta name="my-app/config/environment" content="%7B%7D">
              <link rel="stylesheet" href="/@embroider/virtual/app.css">
              <script type="module" src="https://cdn.example.com/analytics.js"></script>
              <script type="module" src="//cdn.example.com/protocol-relative.js"></script>
            </head>
            <body>
              <script src="/@embroider/virtual/vendor.js"></script>
            </body>
          </html>
        `);
        const devServer = {
          indexHtml: async () => indexHtml,
          origin: async () => "http://127.0.0.1:4200",
        };
        const app = {
          build: vi.fn(async () => {}),
          isDevServer: () => true,
          devServer: () => devServer,
        };
        vi.spyOn(EmberCli, "get").mockReturnValue(app as never);

        const tags = String(await helper.includeEmberScriptTags("frontend"));

        expect(app.build).toHaveBeenCalled();
        expect(tags).toContain(`src="http://127.0.0.1:4200/@vite/client"`);
        expect(tags).toContain(`src="http://127.0.0.1:4200/@embroider/virtual/vendor.js"`);
        expect(tags).toContain(`href="http://127.0.0.1:4200/@embroider/virtual/app.css"`);
        expect(tags).toContain(`name="my-app/config/environment"`);
        expect(tags).toContain(`src="https://cdn.example.com/analytics.js"`);
        expect(tags).toContain(`src="//cdn.example.com/protocol-relative.js"`);
      });
    });

    describe("when the application is a classic build", () => {
      it("mounts the build's scripts onto `prepend`, leaving the ones hosted elsewhere untouched", async () => {
        stubClassicBuild();
        vi.spyOn(Lookup.prototype, "javascriptAssets").mockResolvedValue([
          "assets/vendor-abc123.js",
          "https://cdn.example.com/analytics.js",
          "//cdn.example.com/protocol-relative.js",
        ]);

        const tags = String(
          await helper.includeEmberScriptTags("frontend", { prepend: "http://example.com/" }),
        );

        expect(tags).toContain(`src="http://example.com/assets/vendor-abc123.js"`);
        expect(tags).toContain(`src="https://cdn.example.com/analytics.js"`);
        expect(tags).toContain(`src="//cdn.example.com/protocol-relative.js"`);
      });
    });
  });

  describe("#include_ember_stylesheet_tags", () => {
    describe("when the application is served by Vite's development server", () => {
      it("raises an error pointing at `include_ember_script_tags`", async () => {
        const app = { build: async () => {}, isDevServer: () => true };
        vi.spyOn(EmberCli, "get").mockReturnValue(app as never);

        const error = await helper
          .includeEmberStylesheetTags("frontend")
          .catch((error: unknown) => error);

        expect(error).toBeInstanceOf(NotSupportedError);
        expect((error as Error).message).toMatch(/includeEmberScriptTags/);
      });
    });

    describe("when the application is built with Vite", () => {
      it("raises an error pointing at `include_ember_script_tags`", async () => {
        const app = { build: async () => {}, isDevServer: () => false };
        vi.spyOn(EmberCli, "get").mockReturnValue(app as never);
        vi.spyOn(Paths.prototype, "isVite").mockResolvedValue(true);

        const error = await helper
          .includeEmberStylesheetTags("frontend")
          .catch((error: unknown) => error);

        expect(error).toBeInstanceOf(NotSupportedError);
        expect((error as Error).message).toMatch(/includeEmberScriptTags/);
      });
    });

    describe("when the application is a classic build", () => {
      it("mounts the build's stylesheets onto `prepend`, leaving the ones hosted elsewhere untouched", async () => {
        stubClassicBuild();
        vi.spyOn(Lookup.prototype, "stylesheetAssets").mockResolvedValue([
          "assets/vendor-abc123.css",
          "https://fonts.example.com/css?family=Frontend",
          "//fonts.example.com/protocol-relative.css",
        ]);

        const tags = String(
          await helper.includeEmberStylesheetTags("frontend", { prepend: "http://example.com/" }),
        );

        expect(tags).toContain(`href="http://example.com/assets/vendor-abc123.css"`);
        expect(tags).toContain(`href="https://fonts.example.com/css?family=Frontend"`);
        expect(tags).toContain(`href="//fonts.example.com/protocol-relative.css"`);
      });
    });
  });

  function stubClassicBuild(): void {
    const app = { build: async () => {}, isDevServer: () => false };
    vi.spyOn(EmberCli, "get").mockReturnValue(app as never);
    vi.spyOn(Paths.prototype, "isVite").mockResolvedValue(false);
  }
});
