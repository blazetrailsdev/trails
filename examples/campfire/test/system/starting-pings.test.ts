import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { ApplicationSystemTestCase } from "../application-system-test-case.ts";

describe("StartingPingsTest", () => {
  let t: ApplicationSystemTestCase;
  let page: Page;

  beforeEach(async () => {
    t = new ApplicationSystemTestCase("test");
    await t.setup();
    page = await t.page();
    await t.signIn(page, "kevin@37signals.com");
  });

  afterEach(async () => {
    await t.teardown();
  });

  it("suggesting people to ping", async () => {
    await page.goto(t.url("/rooms/directs/new"));

    await page.locator("[data-autocomplete-target='input']").pressSequentially("Jas");

    await expect
      .element(page.locator("suggestion-option[role='option']", { hasText: "Jason" }))
      .toBeInTheDocument();
  });
});
