import { afterAll, describe, it, expect } from "vitest";
import { TopLevel } from "@blazetrails/activesupport";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { include, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { getFs } from "@blazetrails/ruby-compat/fs-adapter";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { RouteSet } from "../../lib/action-dispatch/routing/route-set.js";
import { ActionDispatch } from "../../lib/namespaces.js";
import { requirePlaywright } from "../../lib/action-dispatch/system-testing/driver.js";
import { SystemTestCase } from "../../lib/action-dispatch/system-test-case.js";
import { Server, vite } from "../../lib/action-dispatch/system-testing/server.js";

const trails = TopLevel.Trails;
TopLevel.Trails = {
  ...trails,
  application: {
    call: async (env: Record<string, unknown>) =>
      String(env["PATH_INFO"]).endsWith("posts")
        ? [
            200,
            { "content-type": "text/html" },
            ['<h1>Posts</h1><label>Title <input name="title" value="Hello"></label>'],
          ]
        : [200, {}, ["from application"]],
  },
} as unknown as typeof TopLevel.Trails;
Server.silencePuma = true;
afterAll(() => {
  TopLevel.Trails = trails;
});
try {
  vite.vitest = await import("vitest");
  vite.createServer = (await import("vite")).createServer;
  vite.playwright = await import("playwright");
  await SystemTestCase.startApplication();
} finally {
  Server.silencePuma = false;
}

describe("SystemTestCase.startApplication", () => {
  it("mounts the application under / and serves it from the Vite dev server", async () => {
    const response = await fetch(new URL("posts", vite.url));
    expect(await response.text()).toContain("Posts");
  });
});

const { chromium } = (await requirePlaywright()) as { chromium: { executablePath(): string } };
const browserInstalled = await getFs().stat!(chromium.executablePath()).then(
  () => true,
  () => false,
);

describe("SystemTestCase", () => {
  it("passes a name its URL helpers lack to an included module's method_missing, then raises", () => {
    class FixturesTest extends TestCase {}
    const seen: unknown[][] = [];
    const Fixtures = {
      methodMissing(this: object, name: string, ...args: unknown[]): unknown {
        if (name !== "posts") return rbCallSuper(this, Fixtures.methodMissing, name, ...args);
        seen.push(args);
        return "a post";
      },
    };
    const proto = Object.getPrototypeOf(SystemTestCase.prototype) as object;
    Object.setPrototypeOf(SystemTestCase.prototype, FixturesTest.prototype);
    include(FixturesTest, Fixtures);
    try {
      const test = new (class extends SystemTestCase {
        testPosts(): void {}
      })("testPosts");
      expect(test.methodMissing("posts", "one")).toBe("a post");
      expect(seen).toEqual([["one"]]);
      expect(() => test.methodMissing("nope")).toThrow(NoMethodError);
    } finally {
      Object.setPrototypeOf(SystemTestCase.prototype, proto);
    }
  });

  it("answers a route helper of the test app by name (system_test_case.rb:191-201)", () => {
    class PostsTest extends SystemTestCase {
      declare postsPath: () => string;
      declare editPostUrl: (post: unknown) => string;
      declare nopePath?: () => string;
      testPosts(): void {}
    }
    const routes = new RouteSet();
    routes.draw(function () {
      this.resources("posts");
    });
    const { testApp } = ActionDispatch;
    ActionDispatch.testApp = { routes: () => routes };
    try {
      const test = new PostsTest("testPosts");
      expect(test.postsPath()).toBe("/posts");
      expect(test.editPostUrl(1)).toBe(new URL("/posts/1/edit", vite.url).href);
      expect(rbObjRespondTo(test, "postsPath")).toBe(true);
      expect(test.nopePath).toBeUndefined();
      expect(PostsTest.prototype.postsPath).toBeUndefined();
      expect(test).toBeInstanceOf(TestCase);
    } finally {
      ActionDispatch.testApp = testApp;
    }
  });

  it("answers no name while there is no test app", () => {
    const { testApp } = ActionDispatch;
    ActionDispatch.testApp = null;
    try {
      const test = new (class extends SystemTestCase {
        declare postsPath?: () => string;
        testPosts(): void {}
      })("testPosts");
      expect(test.postsPath).toBeUndefined();
    } finally {
      ActionDispatch.testApp = testApp;
    }
  });

  it.skipIf(!browserInstalled)(
    "drives a page through the playwright driver",
    async () => {
      class PostsTest extends SystemTestCase {
        testDrivesAPage(): void {}
      }
      PostsTest.drivenBy("playwright", { using: "chromium" });
      const test = new PostsTest("testDrivesAPage");
      const page = await test.page();
      try {
        await page.goto(new URL("posts", vite.url).href);

        await expect.element(page.getByRole("heading")).toBeVisible();
        await expect.element(page.getByText("Posts")).toBeInTheDocument();
        await expect.element(page.getByRole("heading")).toHaveTextContent("Posts");
        await expect.element(page.getByLabel("Title")).toHaveValue("Hello");
        test.assertions += 4;
      } finally {
        await test.afterTeardown();
      }
    },
    30_000,
  );
});
