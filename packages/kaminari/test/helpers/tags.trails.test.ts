import { describe, expect, it } from "vitest";
import { Parameters } from "@blazetrails/actionpack";
import { HashWithIndifferentAccess } from "@blazetrails/activesupport";
import "../test-helper.js";
import { Tag } from "../../lib/helpers/tags.js";

describe("Tag", () => {
  it.each([
    ["Parameters", new Parameters({ format: "json" })],
    ["HashWithIndifferentAccess", new HashWithIndifferentAccess({ format: "json" })],
    ["a plain object", { format: "json" }],
  ])("renders in the request format of a template without formats, from %s", async (_, params) => {
    let formats: unknown;
    const template = {
      params,
      render: (options: { formats: unknown }) => ((formats = options.formats), ""),
    };
    await new Tag(template).toString();
    expect(formats).toEqual(["json", ":html"]);
  });
});
