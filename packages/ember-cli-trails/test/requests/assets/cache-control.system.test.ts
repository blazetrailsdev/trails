import "../../trails-helper.js";
import { describe, expect, it } from "vitest";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { EmberCli } from "@blazetrails/ember-cli-trails";
import { File } from "@blazetrails/ruby-compat/file";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { Trails } from "@blazetrails/trailties";
import { Dummy } from "../../dummy/config/application.js";

describe("GET a JavaScript asset", () => {
  it("responds with the 'Cache-Control' header from Trails", async () => {
    await buildEmberCliAssets();

    const t = new IntegrationTest("Cache-Control");
    t.app = Trails.application!;
    await t.get(`/assets/${javascriptAssetName()}`);

    expect(t.headers!.get("Cache-Control")).toBe(cacheForFiveMinutes());
  });

  async function buildEmberCliAssets(): Promise<void> {
    await EmberCli.get("my-app").build();
  }

  function javascriptAssetName(): string {
    const assets = EmberCli.get("my-app").distPath().join("assets");

    return File.basename(Pathname.glob(assets.join("*.js").toString())[0].toString());
  }

  function cacheForFiveMinutes(): string {
    return Dummy.Application.CACHE_CONTROL_FIVE_MINUTES;
  }
});
