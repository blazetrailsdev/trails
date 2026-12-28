import "../trails-helper.js";
import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { BuildError } from "@blazetrails/ember-cli-trails";
import type { App } from "@blazetrails/ember-cli-trails/app";
import { File } from "@blazetrails/ember-cli-trails/deploy/file";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { Pathname } from "@blazetrails/ruby-compat/pathname";

describe("EmberCli::Deploy::File", () => {
  describe("#index_html", () => {
    describe("when the file is missing", () => {
      it("raises a BuildError", async () => {
        const deploy = new File(buildApp());

        await expect(deploy.indexHtml()).rejects.toThrow(BuildError);
      });
    });

    it("returns the contents of the app's `index_file`", async () => {
      const app = buildApp();
      await createIndex(app.distPath(), "<html></html>");
      const deploy = new File(app);

      const indexHtml = await deploy.indexHtml();

      expect(indexHtml).toBe("<html></html>");
    });
  });

  describe("#mountable?", () => {
    it("returns true", () => {
      const deploy = new File(buildApp());

      const mountable = deploy.isMountable();

      expect(mountable).toBe(true);
    });
  });

  describe("#to_rack", () => {
    it("creates a Rack::Files instance", () => {
      const deploy = new File(buildApp());

      const rackApp = deploy.toRack();

      expect(rackApp).toRespondTo("call");
    });
  });

  async function createIndex(directory: Pathname, contents: string): Promise<void> {
    await directory.join("index.html").write(contents);
  }

  function buildApp(): Pick<App, "distPath" | "checkForErrorsBang"> {
    const tmpdir = new Pathname(Dir.mktmpdir());

    return { distPath: () => tmpdir, checkForErrorsBang: async () => true };
  }
});
