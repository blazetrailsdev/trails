import "../trails-helper.js";
import { describe, it } from "vitest";
import { systemSession } from "../../support/system-session.js";

describe("User views ember app rendering with asset helpers", () => {
  const session = systemSession();

  it("from `/`", async () => {
    await session.visit("/");

    await expectClientSideAsset();
    await expectJavascriptRenderedText();
  });

  it("from `/nested`", async () => {
    await session.visit("/nested");

    await expectClientSideAsset();
    await expectJavascriptRenderedText();
  });

  it("with base_path from `/relative`", async () => {
    await session.visit("/relative");

    await expectClientSideAsset();
    await expectJavascriptRenderedText();
  });

  async function expectClientSideAsset(): Promise<void> {
    await session.page.locator(`img[src*="logo.png"]`).waitFor();
  }

  async function expectJavascriptRenderedText(): Promise<void> {
    await session.page.getByText("Ember app").waitFor();
  }
});
