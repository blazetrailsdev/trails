import { beforeEach, describe, expect, it } from "vitest";
import { ApplicationIntegrationTest, loadFixtures, urlHelpers } from "../test-helper.ts";

describe("PWA", () => {
  let t: ApplicationIntegrationTest;

  beforeEach(async () => {
    await loadFixtures();
    t = new ApplicationIntegrationTest(expect.getState().currentTestName!);
  });

  it("serves the manifest the layout links to", async () => {
    await t.get("/session/new");
    expect(t.response.body).toContain('<link rel="manifest" href="/manifest.json">');

    await t.get(urlHelpers().pwaManifestPath({ format: "json" }));

    t.assertResponse(":success");
    expect(t.response.headers.get("content-type")).toMatch("application/json");
    type Shortcut = { url: string; icons: { src: string }[] };
    const manifest = JSON.parse(t.response.body) as { name: string; shortcuts: Shortcut[] };
    expect(manifest.name).toBe("Bookshelf");
    expect(manifest.shortcuts.map(({ url }) => url)).toEqual(["/books/new", "/books"]);
    for (const { icons } of manifest.shortcuts) {
      await t.get(icons[0].src);
      t.assertResponse(":success");
    }
  });

  it("serves the service worker", async () => {
    await t.get(urlHelpers().pwaServiceWorkerPath({ format: "js" }));

    t.assertResponse(":success");
    expect(t.response.headers.get("content-type")).toMatch("text/javascript");
    expect(t.response.body).toMatch(/^\/\/ Add a service worker for processing Web Push/);
  });
});
