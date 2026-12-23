import "../../../../nokogiri/test/support/setup-extension.js";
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

    describe("#text", () => {
      it("includes header tags (like style)", () => {
        const html = "<style>foo</style><div>bar</div>";
        const expected = "foobar";

        expect(Loofah.html5Fragment(html).text()).toBe(expected);

        expect(HTML5.DocumentFragment.parse(html).text()).toBe(expected);
      });

      it("does not include cdata tags (like comments)", () => {
        const html = "<div>bar<!-- comment1 --></div><!-- comment2 -->";
        const expected = "bar";

        expect(Loofah.html5Fragment(html).text()).toBe(expected);

        expect(HTML5.DocumentFragment.parse(html).text()).toBe(expected);
      });
    });

    describe("#to_text", () => {
      it("add newlines before and after html4 block elements", () => {
        const html = Loofah.html5Fragment(
          "<div>tweedle<h1>beetle</h1>bottle<span>puddle</span>paddle<div>battle</div>muddle</div>",
        );

        expect(html.toText()).toBe("\ntweedle\nbeetle\nbottlepuddlepaddle\nbattle\nmuddle\n");
      });

      it("add newlines before and after html5 block elements", () => {
        const html = Loofah.html5Fragment(
          "<div>tweedle<section>beetle</section>bottle<span>puddle</span>paddle<div>battle</div>muddle</div>",
        );

        expect(html.toText()).toBe("\ntweedle\nbeetle\nbottlepuddlepaddle\nbattle\nmuddle\n");
      });

      it("remove extraneous whitespace", () => {
        const html = Loofah.html5Fragment("<div>tweedle\n\n\t\n \nbeetle</div>");

        expect(html.toText()).toBe("\ntweedle\n\nbeetle\n");
      });

      it("replaces <br> with newlines", () => {
        const html = Loofah.html5Fragment("hello<div>first line<br>second line</div>goodbye");

        expect(html.toText()).toBe("hello\nfirst line\nsecond line\ngoodbye");
      });
    });

    describe("with an `encoding` arg", () => {
      it("sets the parent document's encoding to accordingly", () => {
        const html = Loofah.html5Fragment("<style>foo</style><div>bar</div>", "US-ASCII");

        expect(html.document.encoding).toBe("US-ASCII");
      });
    });
  });
  describe("html5 document", () => {
    describe("#text", () => {
      it("not include head tags (like style)", () => {
        const html = Loofah.html5Document("<style>foo</style><div>bar</div>");

        expect(html.text()).toBe("bar");
      });
    });

    describe("#to_text", () => {
      it("add newlines before and after html4 block elements", () => {
        const html = Loofah.html5Document(
          "<div>tweedle<h1>beetle</h1>bottle<span>puddle</span>paddle<div>battle</div>muddle</div>",
        );

        expect(html.toText()).toBe("\ntweedle\nbeetle\nbottlepuddlepaddle\nbattle\nmuddle\n");
      });

      it("add newlines before and after html5 block elements", () => {
        const html = Loofah.html5Document(
          "<div>tweedle<section>beetle</section>bottle<span>puddle</span>paddle<div>battle</div>muddle</div>",
        );

        expect(html.toText()).toBe("\ntweedle\nbeetle\nbottlepuddlepaddle\nbattle\nmuddle\n");
      });

      it("remove extraneous whitespace", () => {
        const html = Loofah.html5Document("<div>tweedle\n\n\t\n \nbeetle</div>");

        expect(html.toText()).toBe("\ntweedle\n\nbeetle\n");
      });

      it("replaces <br> with newlines", () => {
        const html = Loofah.html5Document(
          "<body>hello<div>first line<br>second line</div>goodbye</body>",
        );

        expect(html.toText()).toBe("hello\nfirst line\nsecond line\ngoodbye");
      });
    });
  });
});
