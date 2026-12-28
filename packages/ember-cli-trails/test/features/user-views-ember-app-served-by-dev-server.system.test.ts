import "../trails-helper.js";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { warn } from "@blazetrails/ruby-compat";
import { devServerOrigin, isWithoutViteBlueprint, stopDevServer } from "../support/dev-server.js";
import { systemSession } from "../support/system-session.js";

describe("User views ember app served by its development server", () => {
  const session = systemSession();

  afterAll(stopDevServer);

  beforeEach((context) => {
    context.skip(
      isWithoutViteBlueprint(),
      "The development server requires the Vite-based blueprint",
    );
    session.page.setDefaultTimeout(60_000);
  });

  afterEach(async (context) => {
    if (context.task.result?.state !== "fail") return;

    warn(`Document for ${JSON.stringify(context.task.name)}:`);
    warn((await session.page.content()).slice(0, 4_000));
    warn("Browser console:");
    for (const entry of session.console) warn(`  ${entry}`);
  });

  it("the application boots from the development server", async () => {
    await session.visit("/dev-server");

    await expectJavascriptRenderedText();
    await expectCsrfTags();
  });

  it("the application's assets are loaded from the development server", async () => {
    await session.visit("/dev-server");

    await expectJavascriptRenderedText();
    await expectViteClient();
    await expectLoadedClientSideAsset();
  });

  async function expectJavascriptRenderedText(): Promise<void> {
    await session.page.getByText("Welcome to Ember").first().waitFor();
  }

  async function expectCsrfTags(): Promise<void> {
    await session.page.locator("meta[name=csrf-param]").waitFor({ state: "attached" });
    await session.page.locator("meta[name=csrf-token]").waitFor({ state: "attached" });
  }

  async function expectViteClient(): Promise<void> {
    await session.page
      .locator(`script[src="${await devServerOrigin()}/@vite/client"]`)
      .waitFor({ state: "attached" });
  }

  async function expectLoadedClientSideAsset(): Promise<void> {
    const image = session.page.locator(`img[src*="logo.png"]`);
    await image.waitFor({ state: "attached" });
    await expect
      .poll(
        () =>
          image.evaluate(
            (image) =>
              (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0,
          ),
        { timeout: 60_000 },
      )
      .toBe(true);
  }
});
