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

  it("shows the setup code of a plugin that needs a provider", async () => {
    await t.get("/");
    const setups = Plugin.all().filter((plugin) => plugin.setup != null);
    expect(texts("h2:contains('Needs a provider') + p + .plugins li h3")).toEqual(
      setups.map((plugin) => plugin.name),
    );

    for (const { name, page, path, setup } of setups) {
      await t.get(path!);
      expect(t.response.status, name).toBe(200);
      expect(texts("h1")).toEqual([page]);
      expect(texts("section > h3")).toEqual([`providers/${setup}.ts`]);
      const code = texts("pre code").at(-1)!;
      expect(code).toContain(`"@blazetrails/${name}"`);
      const [, provider] = /config\.omniauth\(\s*"(\w+)"/.exec(code)!;
      expect(texts("li code")).toContain(`${provider}()`);
      expect(texts("p")).toContainEqual(expect.stringMatching(/^There is no live demo\./));
    }

    await t.get("/unknown-setup");
    expect(t.response.status).toBe(404);
  });

  it("links the OAuth 2 page to the others, and the two OpenID pages to each other", async () => {
    const links = async (path: string) => {
      await t.get(path);
      return [...Nokogiri.HTML5.parse(t.response.body).css("section a")].map((a) => a.get("href"));
    };
    const others = Plugin.all().filter(({ setup }) => setup != null && setup !== "oauth2");
    expect(await links("/oauth2-setup")).toEqual(
      expect.arrayContaining(others.map((plugin) => plugin.path)),
    );
    expect(await links("/openid-setup")).toContain("/openid-connect-setup");
    expect(await links("/openid-connect-setup")).toContain("/openid-setup");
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
