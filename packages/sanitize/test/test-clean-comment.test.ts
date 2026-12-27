import { beforeEach, describe, expect, it } from "vitest";
import { HTML5, Nokogiri, XML, type Node } from "@blazetrails/nokogiri";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Sanitize } from "@blazetrails/sanitize";

await Nokogiri.loadPath["nokogiri/extension"]();

describe("Sanitize::Transformers::CleanComment", () => {
  describe("when :allow_comments is false", () => {
    let s: Sanitize;
    beforeEach(() => {
      s = new Sanitize({ allowComments: false, elements: ["div"] });
    });

    it("should remove comments", () => {
      expect(s.fragment("foo <!-- comment --> bar")).toBe("foo  bar");
      expect(s.fragment("foo <!-- ")).toBe("foo ");
      expect(s.fragment("foo <!-- - -> bar")).toBe("foo ");
      expect(s.fragment("foo <!--\n\n\n\n-->bar")).toBe("foo bar");
      expect(s.fragment("foo <!-- <!-- <!-- --> --> -->bar")).toBe("foo  --&gt; --&gt;bar");
      expect(s.fragment("foo <div <!-- comment -->>bar</div>")).toBe("foo <div>&gt;bar</div>");
      expect(s.fragment("<script><!-- comment --></script>")).toBe("");

      expect(
        Sanitize.fragment("<script><!-- comment --></script>", {
          allowComments: false,
          elements: ["script"],
        }),
      ).toBe("<script><!-- comment --></script>");
    });
  });

  describe("when :allow_comments is true", () => {
    let s: Sanitize;
    beforeEach(() => {
      s = new Sanitize({ allowComments: true, elements: ["div"] });
    });

    it("should allow comments", () => {
      expect(s.fragment("foo <!-- comment --> bar")).toBe("foo <!-- comment --> bar");
      expect(s.fragment("foo <!-- ")).toBe("foo <!-- -->");
      expect(s.fragment("foo <!-- - -> bar")).toBe("foo <!-- - -> bar-->");
      expect(s.fragment("foo <!--\n\n\n\n-->bar")).toBe("foo <!--\n\n\n\n-->bar");
      expect(s.fragment("foo <!-- <!-- <!-- --> --> -->bar")).toBe(
        "foo <!-- <!-- <!-- --> --&gt; --&gt;bar",
      );
      expect(s.fragment("foo <div <!-- comment -->>bar</div>")).toBe("foo <div>&gt;bar</div>");

      expect(
        Sanitize.fragment("<script><!-- comment --></script>", {
          allowComments: true,
          elements: ["script"],
        }),
      ).toBe("<script><!-- comment --></script>");
    });

    it("should remove comments inside text content elements in a foreign namespace", () => {
      const s = new Sanitize({
        allowComments: true,
        elements: ["a", "math", "svg", "textarea"],
        removeContents: false,
      });

      expect(s.fragment("<svg><textarea><!-- comment --></textarea></svg>")).toBe(
        "<svg><textarea></textarea></svg>",
      );
      expect(s.fragment("<math><textarea><a><!-- comment --></a></textarea></math>")).toBe(
        "<math><textarea></textarea></math>",
      );
    });

    it("should remove allowlisted comments inside text content elements in a foreign namespace", () => {
      const s = new Sanitize({
        allowComments: true,
        elements: ["svg", "textarea"],
        removeContents: false,
        transformers: (env: { node: Node }) =>
          env.node.isComment() ? { nodeAllowlist: [env.node] } : null,
      });

      expect(s.fragment("<svg><textarea><!-- comment --></textarea></svg>")).toBe(
        "<svg><textarea></textarea></svg>",
      );
    });

    it("should remove comments that would end early when serialized", () => {
      for (const content of [
        "--><img src=x onerror=alert(1)>",
        "--!><img>",
        "><img>",
        "-><img>",
        "a-->b",
      ]) {
        const frag = HTML5.fragment("<div></div>");
        frag.atCss("div")!.append(new XML.Comment(frag.document, content));
        s.nodeBang(frag);

        expect(frag.toHtml(), `content: ${rbInspect(content)}`).toBe("<div></div>");
      }
    });

    it("should remove allowlisted comments that would end early when serialized", () => {
      const s = new Sanitize({
        elements: ["div"],
        transformers: (env: { node: Node }) =>
          env.node.isComment() ? { nodeAllowlist: [env.node] } : null,
      });

      const frag = HTML5.fragment("<div></div>");
      frag.atCss("div")!.append(new XML.Comment(frag.document, "--><img src=x onerror=alert(1)>"));
      s.nodeBang(frag);

      expect(frag.toHtml()).toBe("<div></div>");
    });

    it("should keep programmatically created comments that wouldn't end early when serialized", () => {
      for (const content of ["-", "--", "a-", "a--", "a--!", "x->", "<!-", "a->b"]) {
        const frag = HTML5.fragment("<div></div>");
        frag.atCss("div")!.append(new XML.Comment(frag.document, content));
        s.nodeBang(frag);

        expect(frag.toHtml(), `content: ${rbInspect(content)}`).toBe(
          `<div><!--${content}--></div>`,
        );
      }
    });

    it("should empty a comment that would end early when serialized if it doesn't have a parent", () => {
      const comment = new XML.Comment(new HTML5.Document(), "--><img src=x onerror=alert(1)>");
      s.nodeBang(comment);

      expect(comment.toHtml()).toBe("<!---->");
    });
  });
});
