import { describe, expect, it } from "vitest";

import { HTML5 } from "@blazetrails/nokogiri";

import { Loofah } from "../../../lib/loofah.js";

describe("IntegrationTestHtml", () => {
  describe("html5 fragment", () => {
    describe("#to_s", () => {
      it("includes header tags (like style)", () => {
        const html = "<style>foo</style><div>bar</div>";
        const expected = "<style>foo</style><div>bar</div>";

        expect(Loofah.html5Fragment(html).toString()).toBe(expected);

        expect(HTML5.DocumentFragment.parse(html).toString()).toBe(expected);
      });
    });

    describe("with an `encoding` arg", () => {
      it("sets the parent document's encoding to accordingly", () => {
        const html = Loofah.html5Fragment("<style>foo</style><div>bar</div>", "US-ASCII");

        expect(html.document.encoding).toBe("US-ASCII");
      });
    });
  });
});
