import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { File } from "@blazetrails/ruby-compat";
import { FixtureSet } from "@blazetrails/activestorage/testing/fixture-set";
import { teardownSystemTest } from "../../../actionpack/test/support/teardown-system-test.js";
import { ApplicationSystemTestCase } from "../application-system-test-case.js";
import { fixturesAll } from "../test-helper.js";

describe("ActionText::RichTextEditorTest", () => {
  fixturesAll();

  let t: ApplicationSystemTestCase;

  beforeEach(() => {
    t = new ApplicationSystemTestCase(expect.getState().currentTestName!);
  });

  afterEach((context) => teardownSystemTest(t, context));

  it("attaches and uploads image file", async () => {
    const page = await t.page();
    const imageFile = new FixtureSet().fileFixture("racecar.jpg");
    const basename = File.basename(imageFile.toString());

    await page.goto(t.newMessageUrl());
    const [fileChooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.getByRole("button", { name: "Attach Files" }).click(),
    ]);
    await fileChooser.setFiles(imageFile.toString());
    await expect
      .element(
        page.locator(
          `trix-editor img[src*="/trails/active_storage/blobs/redirect/"][src$="/${basename}"]`,
        ),
      )
      .toBeInTheDocument();
    await page.getByRole("button", { name: "Create Message" }).click();

    await expect
      .element(
        page.locator(
          `.trix-content img[src*="/trails/active_storage/representations/redirect/"][src$="/${basename}"]`,
        ),
      )
      .toBeInTheDocument();
  }, 60_000);
});
