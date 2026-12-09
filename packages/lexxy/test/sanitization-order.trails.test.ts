import { describe, expect, it } from "vitest";
import { ActionText } from "@blazetrails/actiontext";
import "./test-helper.js";

describe("lexxy.sanitization", () => {
  it("extends the allow-lists an application's to_prepare block assigned", () => {
    const tags = [...ActionText.ContentHelper!.allowedTags!];
    expect(tags).toContain("bc-mention");
    expect(tags).toContain("video");

    const attributes = [...ActionText.ContentHelper!.allowedAttributes!];
    expect(attributes).toContain("gid");
    expect(attributes).toContain("data-language");
  });
});
