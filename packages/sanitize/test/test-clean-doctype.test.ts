import { beforeEach, describe, expect, it } from "vitest";
import { Nokogiri } from "@blazetrails/nokogiri";
import { Sanitize } from "@blazetrails/sanitize";

await Nokogiri.loadPath["nokogiri/extension"]();

describe("Sanitize::Transformers::CleanDoctype", () => {
  describe("when :allow_doctype is false", () => {
    let s: Sanitize;
    beforeEach(() => {
      s = new Sanitize({ allowDoctype: false, elements: ["html"] });
    });

    it("should remove doctype declarations", () => {
      expect(s.document("<!DOCTYPE html><html>foo</html>")).toBe("<html>foo</html>");
      expect(s.fragment("<!DOCTYPE html>foo")).toBe("foo");
    });

    it("should not allow doctype definitions in fragments", () => {
      expect(s.fragment("<!DOCTYPE html><html>foo</html>")).toBe("foo");

      expect(s.fragment('<!DOCTYPE html PUBLIC "-//W3C//DTD HTML 4.01//EN"><html>foo</html>')).toBe(
        "foo",
      );

      expect(
        s.fragment(
          '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN"\n    "http://www.w3.org/TR/xhtml1/DTD/xhtml1-strict.dtd"><html>foo</html>',
        ),
      ).toBe("foo");
    });
  });

  describe("when :allow_doctype is true", () => {
    let s: Sanitize;
    beforeEach(() => {
      s = new Sanitize({ allowDoctype: true, elements: ["html"] });
    });

    it("should allow doctype declarations in documents", () => {
      expect(s.document("<!DOCTYPE html><html>foo</html>")).toBe("<!DOCTYPE html><html>foo</html>");

      expect(s.document('<!DOCTYPE html PUBLIC "-//W3C//DTD HTML 4.01//EN"><html>foo</html>')).toBe(
        "<!DOCTYPE html><html>foo</html>",
      );

      expect(
        s.document(
          '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN"\n    "http://www.w3.org/TR/xhtml1/DTD/xhtml1-strict.dtd"><html>foo</html>',
        ),
      ).toBe("<!DOCTYPE html><html>foo</html>");
    });

    it("should not allow obviously invalid doctype declarations in documents", () => {
      expect(s.document("<!DOCTYPE blah blah blah><html>foo</html>")).toBe(
        "<!DOCTYPE html><html>foo</html>",
      );

      expect(s.document("<!DOCTYPE blah><html>foo</html>")).toBe("<!DOCTYPE html><html>foo</html>");

      expect(s.document('<!DOCTYPE html BLAH "-//W3C//DTD HTML 4.01//EN"><html>foo</html>')).toBe(
        "<!DOCTYPE html><html>foo</html>",
      );

      expect(s.document("<!whatever><html>foo</html>")).toBe("<html>foo</html>");
    });

    it("should not allow doctype definitions in fragments", () => {
      expect(s.fragment("<!DOCTYPE html><html>foo</html>")).toBe("foo");

      expect(s.fragment('<!DOCTYPE html PUBLIC "-//W3C//DTD HTML 4.01//EN"><html>foo</html>')).toBe(
        "foo",
      );

      expect(
        s.fragment(
          '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN"\n    "http://www.w3.org/TR/xhtml1/DTD/xhtml1-strict.dtd"><html>foo</html>',
        ),
      ).toBe("foo");
    });
  });
});
