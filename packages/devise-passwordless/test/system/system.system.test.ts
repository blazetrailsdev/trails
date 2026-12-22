import { describe, expect, it } from "vitest";
import { systemSession } from "../application-system-test-case.js";

describe("App startup", () => {
  const page = systemSession();

  it("has a homepage", async () => {
    await page.visit("/");

    expect(page.statusCode).toBe(200);
  }, 60_000);
});
