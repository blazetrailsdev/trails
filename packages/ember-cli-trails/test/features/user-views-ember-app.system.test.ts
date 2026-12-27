import "../trails-helper.js";
import { describe, expect, it } from "vitest";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { EmberCli } from "@blazetrails/ember-cli-trails";
import { Trails } from "@blazetrails/trailties";
import { systemSession } from "../support/system-session.js";

interface UrlHelpers {
  includeIndexPath(options: object): string;
}

describe("User views ember app", () => {
  const session = systemSession();

  it("using route helper", async () => {
    await session.visit("/");

    await expectClientSideAsset();
    await expectJavascriptRenderedText();
    await expectCsrfTags();
  });

  describe("using custom controller", () => {
    it("rendering with asset helpers", async () => {
      await session.visit("/asset-helpers");

      await expectClientSideAsset();
      await expectJavascriptRenderedText();
      await expectNoCsrfTags();
    });

    it("rendering with index helper", async () => {
      await session.visit("/no-block");

      await expectJavascriptRenderedText();
      await expectNoCsrfTags();

      await session.visit("/empty-block");

      await expectJavascriptRenderedText();
      await expectCsrfTags();

      await session.visit("/head-and-body-block");

      await expectJavascriptRenderedText();
      await expectCsrfTags();
      await expectTrailsInjectedText();
    });
  });

  it("remaps the document's asset URLs onto the mount point", async (context) => {
    context.skip(
      !EmberCli.get("my-app").paths.isVite(),
      "Root-relative asset URLs are only remapped for Vite builds",
    );

    const t = await visit(includeIndexPath());

    const html = t.response.body;
    expect(html).toMatch(/<script[^>]* src="\/no-block\//);
    expect(html).not.toMatch(/<script[^>]* src="\/@embroider/);
  });

  it("is redirected with trailing slash", async () => {
    expect(includeIndexPath()).toBe("/no-block");

    const t = await visit(includeIndexPath());

    expect(t.request.originalFullpath).toBe("/no-block/");
  });

  it("is redirected with trailing slash with query params", async () => {
    expect(includeIndexPath({ query: "foo" })).toBe("/no-block?query=foo");

    const t = await visit(includeIndexPath({ query: "foo" }));

    expect(t.request.originalFullpath).toBe("/no-block/?query=foo");
  });

  it("is not redirected with trailing slash with params", async () => {
    expect(includeIndexPath({ query: "foo" })).toBe("/no-block?query=foo");

    const t = await visit("/no-block/?query=foo");

    expect(t.request.originalFullpath).toBe("/no-block/?query=foo");
  });

  async function visit(path: string): Promise<IntegrationTest> {
    const t = new IntegrationTest("User views ember app");
    t.app = Trails.application!;
    await t.get(path);
    while (t.response.isRedirect) await t.followRedirectBang();

    return t;
  }

  function includeIndexPath(options: object = {}): string {
    return (Trails.application!.routes().urlHelpers() as unknown as UrlHelpers).includeIndexPath(
      options,
    );
  }

  async function expectClientSideAsset(): Promise<void> {
    await session.page.locator(`img[src*="logo.png"]`).waitFor();
  }

  async function expectTrailsInjectedText(): Promise<void> {
    await session.page.getByText("Hello from Trails").waitFor();
  }

  async function expectJavascriptRenderedText(): Promise<void> {
    await session.page.getByText("Welcome to Ember").first().waitFor();
  }

  async function expectNoCsrfTags(): Promise<void> {
    expect(await session.page.locator("meta[name=csrf-param]").count()).toBe(0);
    expect(await session.page.locator("meta[name=csrf-token]").count()).toBe(0);
  }

  async function expectCsrfTags(): Promise<void> {
    await session.page.locator("meta[name=csrf-param]").waitFor({ state: "attached" });
    await session.page.locator("meta[name=csrf-token]").waitFor({ state: "attached" });
  }
});
