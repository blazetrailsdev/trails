import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { Current } from "@blazetrails/activestorage";
import { StringIO } from "@blazetrails/ruby-compat";
import type { Book } from "../../app/models/book.ts";
import { ApplicationIntegrationTest, fixture, loadFixtures } from "../test-helper.ts";

describe("ActiveStorageAuthorizationTest", () => {
  beforeEach(loadFixtures);

  it("lets a browser keep a disk URL for a year", async () => {
    const t = new ApplicationIntegrationTest("caching");
    const io = new StringIO(
      readFileSync(new URL("../fixtures/files/reading.webp", import.meta.url)),
    );
    const book = await fixture<Book>("books", "handbook");
    await book.updateBang({ published: true });
    await book.cover.attach({ io, filename: "reading.webp", content_type: "image/webp" });
    const { cover } = await fixture<Book>("books", "handbook");
    await cover.load();
    await (await cover.attachment)!.blob;

    Current.urlOptions = { host: "www.example.com", protocol: "http" };
    const { pathname, search } = new URL(
      await (cover as unknown as { url(): Promise<string> }).url(),
    );
    await t.get(`${pathname}${search}`);

    t.assertResponse(":success");
    expect(t.response.headers.get("cache-control")).toBe("max-age=31556952, private");
  });
});
