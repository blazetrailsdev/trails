import { Pathname } from "@blazetrails/ruby-compat";
import { afterAll, describe, it, expect, inject } from "vitest";
import { TopLevel } from "@blazetrails/activesupport";
import { assertEqual } from "@blazetrails/activesupport/testing/assertions";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { getFs } from "@blazetrails/ruby-compat/fs-adapter";
import { SystemTestCase } from "../../lib/action-dispatch/system-test-case.js";
import { vite } from "../../lib/action-dispatch/system-testing/server.js";
import { imagePath } from "../../lib/action-dispatch/system-testing/test-helpers/screenshot-helper.js";

const trails = TopLevel.Trails;
let slowRequest = "";
const answerSlowly = async () => {
  slowRequest = "started";
  await new Promise((resolve) => setTimeout(resolve, 500));
  slowRequest = "finished";
  return 200;
};
TopLevel.Trails = {
  ...trails,
  root: () => new Pathname(Dir.pwd()),
  application: {
    call: async ({ PATH_INFO }: Record<string, unknown>) => [
      PATH_INFO === "/slow" ? await answerSlowly() : 200,
      { "content-type": "text/html" },
      ['<h1>Posts</h1><label>Title <input name="title" value="Hello"></label>'],
    ],
  },
} as unknown as typeof TopLevel.Trails;
afterAll(() => {
  TopLevel.Trails = trails;
});
vite.vitest = await import("vitest");
vite.createServer = (await import("vite")).createServer;
vite.playwright = await import("playwright");
await SystemTestCase.startApplication();

class PostsTest extends SystemTestCase {
  async testVisitingThePosts(): Promise<void> {
    const page = await this.page();
    await page.goto(new URL("posts", vite.url).href);
    await expect.element(page.getByRole("heading")).toHaveTextContent("Posts");
    await expect.element(page.getByLabel("Title")).toHaveValue("Hello");
    this.assertions += 2;
  }

  async testHeadingIsComments(): Promise<void> {
    const page = await this.page();
    await page.goto(new URL("posts", vite.url).href);
    this.assertions += 1;
    assertEqual("Comments", await page.getByRole("heading").textContent());
  }
}
PostsTest.drivenBy("playwright", { using: "chromium" });

describe("SystemTestCase driven by playwright", () => {
  it("visits a page and asserts on it", async () => {
    const test = await new PostsTest("testVisitingThePosts").run();
    expect(test.failures).toEqual([]);
  }, 60_000);

  it("takes a screenshot of a failed test into the screenshot directory", async () => {
    const test = new PostsTest("testHeadingIsComments");
    const result = await test.run();
    expect(result.isPassed()).toBe(false);
    const path = imagePath.call(test);
    expect(path).toContain(`${inject("screenshotDirectory")}/failures_`);
    expect((await getFs().stat!(path)).size).toBeGreaterThan(0);
  }, 60_000);

  it("waits for the requests of a closed page", async () => {
    const test = new PostsTest("testVisitingThePosts");
    const page = await test.page();
    await page.goto(new URL("posts", vite.url).href);
    await page.evaluate(() => void (new Image().src = "/slow"));
    await expect.poll(() => slowRequest).toBe("started");
    await test.afterTeardown();
    expect(slowRequest).toBe("finished");
    expect(page.isClosed()).toBe(true);
    expect(await test.page()).not.toBe(page);
    await test.afterTeardown();
  }, 60_000);
});
