import { Nokogiri } from "@blazetrails/nokogiri";
import { beforeEach, describe, expect, it } from "vitest";
import { ApplicationIntegrationTest } from "../test-helper.ts";

const { Plugin } = await import("../../app/models/plugin.ts");

describe("GalleryTest", () => {
  let t: ApplicationIntegrationTest;

  const texts = (selector: string) =>
    [...Nokogiri.HTML5.parse(t.response.body).css(selector)].map((node) => node.text().trim());

  beforeEach(() => {
    t = new ApplicationIntegrationTest("gallery");
  });

  it("lists every plugin with what it adds, and says which are still to come", async () => {
    await t.get("/");
    expect(t.response.status).toBe(200);

    expect(texts(".plugins h3").sort()).toEqual(
      Plugin.all()
        .map((plugin) => plugin.name)
        .sort(),
    );
    const toCome = Plugin.all().filter((plugin) => !plugin.isReady());
    expect(texts("h2:contains('Still to come') + .plugins li h3 + p")).toEqual(
      toCome.map((plugin) => plugin.adds),
    );
  });

  it("gives a plugin page the same four parts", async () => {
    await t.get("/letter-opener");
    expect(t.response.status).toBe(200);
    expect(texts("title")).toEqual(["How mail opens"]);
    expect(texts("h1")).toEqual(["How mail opens"]);
    expect(texts("h2")).toEqual(["What it adds", "Try it", "Demo buttons", "Files to read"]);
    expect(texts(".demo button, .demo input[type=submit]").length).toBe(1);
  });
});
