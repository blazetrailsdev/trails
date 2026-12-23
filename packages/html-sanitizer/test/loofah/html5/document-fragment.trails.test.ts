import "../../../../nokogiri/test/support/setup-extension.js";
import { describe, expect, it } from "vitest";

import { Loofah } from "../../../lib/loofah.js";

describe("Loofah::HTML5::DocumentFragment", () => {
  it("reencodes a binary input before parsing it", () => {
    const fragment = Loofah.HTML5.DocumentFragment.parse(new TextEncoder().encode("<p>hé</p>"));

    expect(fragment.toString()).toBe("<p>h&#xc3;&#xa9;</p>");
    expect(fragment.document.encoding).toBe("ASCII-8BIT");
  });
});
