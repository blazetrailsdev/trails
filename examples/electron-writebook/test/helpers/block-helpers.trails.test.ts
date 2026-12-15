import { beforeEach, describe, expect, it } from "vitest";
import { Nokogiri } from "@blazetrails/nokogiri";
import { ApplicationIntegrationTest, resetDatabase } from "../test-helper.ts";
import { Book } from "../../app/models/book.ts";

describe("BlockHelpersTest", () => {
  beforeEach(resetDatabase);

  const page = async (
    t: ApplicationIntegrationTest,
    path: string,
  ): Promise<ReturnType<typeof Nokogiri.HTML5.fragment>> => {
    await t.get(path);
    expect(t.response.status).toBe(200);
    const html = String(await t.response.body);
    expect(html).not.toContain("Promise");
    return Nokogiri.HTML5.fragment(html);
  };

  it("translation buttons render their button and dialog", async () => {
    const t = new ApplicationIntegrationTest("translations");
    await t.firstRun();
    await t.delete("/session");
    const html = await page(t, "/session/new");
    expect(html.css("div.position-relative > button.btn > img.color-icon").length).toBe(2);
    expect(html.css("div.position-relative > dialog > dl.language-list").length).toBe(2);
  });

  it("the first page link renders its button and title", async () => {
    const t = new ApplicationIntegrationTest("first-leaf");
    await t.firstRun();
    await t.post("/books", { params: { book: { title: "Notes" } } });
    const book = (await Book.first())!;
    await t.post(`/books/${book.id}/pages`, {
      params: { leaf: { title: "One" }, page: { body: "first" } },
      headers: { Accept: "text/vnd.turbo-stream.html" },
    });
    const html = await page(t, `/${book.id}/${book.slug}`);
    expect(html.css("a[hidden] > span.btn > img").length).toBe(1);
    expect(html.css("a[hidden] > span.overflow-ellipsis").text()).toBe("One");
  });
});
