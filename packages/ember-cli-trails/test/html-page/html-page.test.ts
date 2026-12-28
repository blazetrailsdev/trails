import { describe, expect, it } from "vitest";
import { HtmlPage } from "@blazetrails/ember-cli-trails/html-page/html-page";

describe("HtmlPage", () => {
  it("has a version number", () => {
    expect(HtmlPage.VERSION).not.toBeNull();
  });
});
