import { describe, expect, it } from "vitest";
import { teardownSystemTest } from "../../../actionpack/test/support/teardown-system-test.js";
import { ApplicationSystemTestCase } from "../application-system-test-case.js";

describe("ConsoleHelperTest", () => {
  it("fails a test that logs an error to the console", async (context) => {
    const t = new ApplicationSystemTestCase("test");
    await t.beforeSetup();
    const page = await t.page();
    await page.evaluate(() => console.error("from the page"));

    await expect(teardownSystemTest(t, context)).rejects.toThrow("from the page");
  }, 60_000);
});
