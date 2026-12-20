import { describe, expect, it } from "vitest";
import { Form } from "../lib/form.js";

describe("OmniAuth::Form", () => {
  it("replaces a false title with the default title", () => {
    expect(new Form({ title: false }).toHtml()).toContain(
      "<title>Authentication Info Required</title>",
    );
  });
});
