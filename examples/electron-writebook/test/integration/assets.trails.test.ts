import { beforeEach, describe, expect, it } from "vitest";
import { ApplicationIntegrationTest, fixture, loadFixtures } from "../test-helper.ts";
import type { Book } from "../../app/models/book.ts";
import type { Leaf } from "../../app/models/leaf.ts";

describe("AssetsTest", () => {
  let t: ApplicationIntegrationTest;

  const body = async (path: string): Promise<string> => {
    await t.get(path);
    expect(t.response.status, path).toBe(200);
    return String(await t.response.body);
  };

  const builtAssets = (html: string): string[] => [
    ...new Set([...html.matchAll(/"(?:https?:\/\/[^/"]+)?(\/vite-test\/[^"]+)/g)].map((m) => m[1])),
  ];

  beforeEach(async () => {
    await loadFixtures();
    t = new ApplicationIntegrationTest("assets");
    await t.signIn("kevin");
  });

  it("every image, script and stylesheet the pages link to is served", async () => {
    const book = await fixture<Book>("books", "handbook");
    const leaf = await fixture<Leaf>("leaves", "welcome_page");
    const linked = new Set<string>();
    for (const path of [
      "/",
      "/books/new",
      `/books/${book.id}/edit`,
      `/${book.id}/${book.slug}`,
      `/books/${book.id}/pages/${leaf.id}/edit`,
    ]) {
      const html = await body(path);
      expect(html).not.toContain("[object Promise]");
      expect(html).not.toContain('"/assets/');
      for (const asset of builtAssets(html)) linked.add(asset);
    }

    const stylesheets = [...linked].filter((path) => path.endsWith(".css"));
    expect(stylesheets.length).toBe(1);
    expect([...linked].filter((path) => path.endsWith(".js")).length).toBeGreaterThan(0);
    expect([...linked].filter((path) => path.endsWith(".svg")).length).toBeGreaterThan(0);
    expect([...linked].filter((path) => path.endsWith(".png")).length).toBeGreaterThan(0);

    const urls = [...(await body(stylesheets[0])).matchAll(/url\((["']?)(.*?)\1\)/g)]
      .map((m) => m[2])
      .filter((url) => !url.startsWith("data:"));
    expect(urls.filter((url) => url.includes("/cover-")).length).toBeGreaterThanOrEqual(7);
    for (const url of urls) expect(url).toMatch(/^\/vite-test\//);

    for (const path of [...linked, ...urls]) await body(path);
  });
});
