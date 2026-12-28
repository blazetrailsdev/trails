import "../../trails-helper.js";
import { describe, expect, it, vi } from "vitest";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { stripHeredoc } from "@blazetrails/activesupport";
import { EmberCli } from "@blazetrails/ember-cli-trails";
import { Trails } from "@blazetrails/trailties";

describe("GET a page that renders the Ember app outside of `mount_ember_app`", () => {
  it("ignores a mount point named by the request", async () => {
    stubViteBuild(
      stripHeredoc(`
        <html><head>
        <script type="module" src="/assets/app.js"></script>
        <link rel="stylesheet" href="/assets/app.css">
        </head><body></body></html>
      `),
    );

    const t = new IntegrationTest("mount point");
    t.app = Trails.application!;
    await t.get("/outside-the-mount", { params: { emberMountPoint: "//attacker.example" } });

    expect(t.response.body).toContain(`src="/assets/app.js"`);
    expect(t.response.body).toContain(`href="/assets/app.css"`);
    expect(t.response.body).not.toContain("attacker.example");
  });

  function stubViteBuild(indexHtml: string): void {
    const app = EmberCli.get("my-app");

    vi.spyOn(app, "build").mockResolvedValue();
    vi.spyOn(app.paths, "isVite").mockReturnValue(true);
    vi.spyOn(app as never as { deploy(): unknown }, "deploy").mockReturnValue({
      indexHtml: async () => indexHtml,
    });
  }
});
