import { describe, expect, it, vi } from "vitest";

import { HTML5 } from "@blazetrails/nokogiri";

import { Loofah } from "../../../lib/loofah.js";
import { ScrubBehavior } from "../../../lib/loofah/concerns.js";

const INVALID_FRAGMENT = "<invalid>foo<p>bar</p>bazz</invalid><div>quux</div>";
const INVALID_ESCAPED =
  "&lt;invalid&gt;foo&lt;p&gt;bar&lt;/p&gt;bazz&lt;/invalid&gt;<div>quux</div>";
const INVALID_PRUNED = "<div>quux</div>";
const INVALID_STRIPPED = "foo<p>bar</p>bazz<div>quux</div>";

const WHITEWASH_FRAGMENT =
  "<o:div>no</o:div><div id='no'>foo</div><invalid>bar</invalid><!--[if gts mso9]><div>microsofty stuff</div><![endif]-->";
const WHITEWASH_RESULT = "<div>foo</div>";

const NOFOLLOW_FRAGMENT = '<a href="http://www.example.com/">Click here</a>';
const NOFOLLOW_RESULT = '<a href="http://www.example.com/" rel="nofollow">Click here</a>';

const TARGET_FRAGMENT = '<a href="http://www.example.com/">Click here</a>';
const TARGET_RESULT = '<a href="http://www.example.com/" target="_blank">Click here</a>';

const ANCHOR_TARGET_FRAGMENT = '<a href="#top">Click here</a>';
const ANCHOR_TARGET_RESULT = '<a href="#top">Click here</a>';

const TARGET_WITH_TOP_FRAGMENT = '<a href="http://www.example.com/" target="_top">Click here</a>';
const TARGET_WITH_TOP_RESULT = '<a href="http://www.example.com/" target="_blank">Click here</a>';

const NOFOLLOW_WITH_REL_FRAGMENT =
  '<a href="http://www.example.com/" rel="noopener">Click here</a>';
const NOFOLLOW_WITH_REL_RESULT =
  '<a href="http://www.example.com/" rel="noopener nofollow">Click here</a>';

const NOOPENER_FRAGMENT = '<a href="http://www.example.com/">Click here</a>';
const NOOPENER_RESULT = '<a href="http://www.example.com/" rel="noopener">Click here</a>';

const NOOPENER_WITH_REL_FRAGMENT =
  '<a href="http://www.example.com/" rel="nofollow">Click here</a>';
const NOOPENER_WITH_REL_RESULT =
  '<a href="http://www.example.com/" rel="nofollow noopener">Click here</a>';

const NOREFERRER_FRAGMENT = '<a href="http://www.example.com/">Click here</a>';
const NOREFERRER_RESULT = '<a href="http://www.example.com/" rel="noreferrer">Click here</a>';

const NOREFERRER_WITH_REL_FRAGMENT =
  '<a href="http://www.example.com/" rel="noopener">Click here</a>';
const NOREFERRER_WITH_REL_RESULT =
  '<a href="http://www.example.com/" rel="noopener noreferrer">Click here</a>';

const UNPRINTABLE_FRAGMENT = "<b>Lo ofah ro cks!</b><script>x y</script>";
const UNPRINTABLE_RESULT = "<b>Loofah rocks!</b><script>xy</script>";

const BREAKPOINT_FRAGMENT =
  "<p>Some text here in a logical paragraph.<br><br>Some more text, apparently a second paragraph.<br><br>Et cetera...</p>";
const BREAKPOINT_RESULT =
  "<p>Some text here in a logical paragraph.</p><p>Some more text, apparently a second paragraph.</p><p>Et cetera...</p>";

const ENTITY_FRAGMENT =
  "<p>this is &lt; that &quot;&amp;&quot; the other &gt; boo&apos;ya</p><div>w00t</div>";

describe("IntegrationTestScrubbers", () => {
  describe("scrubbing shortcuts", () => {
    describe("#scrub_html5_fragment", () => {
      it("is a shortcut for parse-and-scrub", () => {
        const mockDoc = HTML5.DocumentFragment.parse("");
        const parse = vi.spyOn(HTML5.DocumentFragment, "parse").mockReturnValue(mockDoc);
        const scrubBang = vi.spyOn(ScrubBehavior.Node, "scrubBang").mockReturnValue(mockDoc);
        try {
          Loofah.scrubHtml5Fragment("string", "method");
          expect(parse).toHaveBeenCalledWith("string");
          expect(scrubBang).toHaveBeenCalledWith(mockDoc, "method");
        } finally {
          parse.mockRestore();
          scrubBang.mockRestore();
        }
      });
    });
  });

  for (const klass of [HTML5.Document, HTML5.DocumentFragment]) {
    const wrap = (html: string) =>
      klass === HTML5.Document ? `<html><body>${html}</body></html>` : html;

    describe("Node", () => {
      describe("#scrub!", () => {
        it("only scrub subtree", () => {
          const xml = klass.parse(
            wrap(
              "<div class='scrub'><script>I should be removed</script></div><div class='noscrub'><script>I should remain</script></div>",
            ),
          );
          const node = xml.atCss("div.scrub") as never;
          ScrubBehavior.Node.scrubBang(node, "prune");

          expect(xml.toString()).toMatch(/I should remain/);
          expect(xml.toString()).not.toMatch(/I should be removed/);
        });
      });
    });

    describe("NodeSet", () => {
      describe("#scrub!", () => {
        it("only scrub subtrees", () => {
          const xml = klass.parse(
            wrap(
              "<div class='scrub'><script>I should be removed</script></div><div class='noscrub'><script>I should remain</script></div><div class='scrub'><script>I should also be removed</script></div>",
            ),
          );
          const nodeSet = xml.css("div.scrub");

          expect(nodeSet.length).toBe(2);
          ScrubBehavior.NodeSet.scrubBang(nodeSet, "prune");

          expect(xml.toString()).toMatch(/I should remain/);
          expect(xml.toString()).not.toMatch(/I should be removed/);
          expect(xml.toString()).not.toMatch(/I should also be removed/);
        });
      });
    });
  }

  describe("#to_s", () => {
    it("generate HTML", () => {
      const doc = HTML5.Document.parse(
        "<html><head><title>quux</title></head><body><div>foo</div></body></html>",
      );
      const string = doc.toString();

      expect(doc.xpath("/html").first()).not.toBeUndefined();
      expect(doc.xpath("/html/head").first()).not.toBeUndefined();
      expect(doc.xpath("/html/body").first()).not.toBeUndefined();

      expect(string).not.toMatch(/<!DOCTYPE/);

      expect(string).toMatch(/<html>/);
      expect(string).toMatch(/<head>/);
      expect(string).toMatch(/<body>/);
    });
  });
  describe("#serialize", () => {
    it("generate HTML", () => {
      const doc = HTML5.Document.parse(
        "<html><head><title>quux</title></head><body><div>foo</div></body></html>",
      );
      const string = doc.serialize();

      expect(doc.xpath("/html").first()).not.toBeUndefined();
      expect(doc.xpath("/html/head").first()).not.toBeUndefined();
      expect(doc.xpath("/html/body").first()).not.toBeUndefined();

      expect(string).not.toMatch(/<!DOCTYPE/);

      expect(string).toMatch(/<html>/);
      expect(string).toMatch(/<head>/);
      expect(string).toMatch(/<body>/);
    });
  });
  describe("#to_s", () => {
    it("not remove entities", () => {
      const string = HTML5.DocumentFragment.parse(ENTITY_FRAGMENT).toString();

      expect(string).toMatch(/this is &lt;/);
    });
  });

  {
    const scrubbed = (fragment: string, method: string) => {
      const doc = HTML5.Document.parse(`<html><body>${fragment}</body></html>`);
      const result = ScrubBehavior.Node.scrubBang(doc, method);
      expect(result).toBe(doc);
      return doc.xpath("/html/body").innerHtml();
    };

    describe("#scrub!", () => {
      describe(":escape", () => {
        it("escape bad tags", () => {
          expect(scrubbed(INVALID_FRAGMENT, "escape")).toBe(INVALID_ESCAPED);
        });
      });

      describe(":prune", () => {
        it("prune bad tags", () => {
          expect(scrubbed(INVALID_FRAGMENT, "prune")).toBe(INVALID_PRUNED);
        });
      });

      describe(":strip", () => {
        it("strip bad tags", () => {
          expect(scrubbed(INVALID_FRAGMENT, "strip")).toBe(INVALID_STRIPPED);
        });
      });

      describe(":whitewash", () => {
        it("whitewash the markup", () => {
          expect(scrubbed(WHITEWASH_FRAGMENT, "whitewash")).toBe(WHITEWASH_RESULT);
        });
      });

      describe(":nofollow", () => {
        it("add a 'nofollow' attribute to hyperlinks", () => {
          expect(scrubbed(NOFOLLOW_FRAGMENT, "nofollow")).toBe(NOFOLLOW_RESULT);
        });
      });

      describe(":targetblank", () => {
        describe("when target is not set", () => {
          it("adds a target='_blank' attribute to hyperlinks", () => {
            expect(scrubbed(TARGET_FRAGMENT, "targetblank")).toBe(TARGET_RESULT);
          });

          it("skips target attribute when linking to anchor", () => {
            expect(scrubbed(ANCHOR_TARGET_FRAGMENT, "targetblank")).toBe(ANCHOR_TARGET_RESULT);
          });
        });

        describe("when target is set", () => {
          it("replaces existing 'target' attribute with '_blank' to hyperlinks", () => {
            expect(scrubbed(TARGET_WITH_TOP_FRAGMENT, "targetblank")).toBe(TARGET_WITH_TOP_RESULT);
          });
        });
      });

      describe(":unprintable", () => {
        it("removes unprintable unicode characters", () => {
          expect(scrubbed(UNPRINTABLE_FRAGMENT, "unprintable")).toBe(UNPRINTABLE_RESULT);
        });
      });

      describe(":double_breakpoint", () => {
        it("replaces double line breaks with paragraph tags", () => {
          expect(scrubbed(BREAKPOINT_FRAGMENT, "double-breakpoint").replaceAll("\n", "")).toBe(
            BREAKPOINT_RESULT,
          );
        });
      });
    });
  }

  {
    const scrubbed = (fragment: string, method: string) => {
      const doc = HTML5.DocumentFragment.parse(`<div>${fragment}</div>`);
      const result = ScrubBehavior.Node.scrubBang(doc, method);
      expect(result).toBe(doc);
      return doc.xpath("./div").innerHtml();
    };

    describe("#scrub!", () => {
      describe(":escape", () => {
        it("escape bad tags", () => {
          expect(scrubbed(INVALID_FRAGMENT, "escape")).toBe(INVALID_ESCAPED);
        });
      });

      describe(":prune", () => {
        it("prune bad tags", () => {
          expect(scrubbed(INVALID_FRAGMENT, "prune")).toBe(INVALID_PRUNED);
        });
      });

      describe(":strip", () => {
        it("strip bad tags", () => {
          expect(scrubbed(INVALID_FRAGMENT, "strip")).toBe(INVALID_STRIPPED);
        });
      });

      describe(":whitewash", () => {
        it("whitewash the markup", () => {
          expect(scrubbed(WHITEWASH_FRAGMENT, "whitewash")).toBe(WHITEWASH_RESULT);
        });
      });

      describe(":nofollow", () => {
        describe("for a hyperlink that does not have a rel attribute", () => {
          it("add a 'nofollow' attribute to hyperlinks", () => {
            expect(scrubbed(NOFOLLOW_FRAGMENT, "nofollow")).toBe(NOFOLLOW_RESULT);
          });
        });

        describe("for a hyperlink that does have a rel attribute", () => {
          it("appends nofollow to rel attribute", () => {
            expect(scrubbed(NOFOLLOW_WITH_REL_FRAGMENT, "nofollow")).toBe(NOFOLLOW_WITH_REL_RESULT);
          });
        });
      });

      describe(":noopener", () => {
        describe("for a hyperlink without a 'rel' attribute", () => {
          it("add a 'noopener' attribute to hyperlinks", () => {
            expect(scrubbed(NOOPENER_FRAGMENT, "noopener")).toBe(NOOPENER_RESULT);
          });
        });

        describe("for a hyperlink that does have a rel attribute", () => {
          it("appends 'noopener' to 'rel' attribute", () => {
            expect(scrubbed(NOOPENER_WITH_REL_FRAGMENT, "noopener")).toBe(NOOPENER_WITH_REL_RESULT);
          });
        });
      });

      describe(":noreferrer", () => {
        describe("for a hyperlink without a 'rel' attribute", () => {
          it("add a 'noreferrer' attribute to hyperlinks", () => {
            expect(scrubbed(NOREFERRER_FRAGMENT, "noreferrer")).toBe(NOREFERRER_RESULT);
          });
        });

        describe("for a hyperlink that does have a rel attribute", () => {
          it("appends 'noreferrer' to 'rel' attribute", () => {
            expect(scrubbed(NOREFERRER_WITH_REL_FRAGMENT, "noreferrer")).toBe(
              NOREFERRER_WITH_REL_RESULT,
            );
          });
        });
      });

      describe(":unprintable", () => {
        it("removes unprintable unicode characters", () => {
          expect(scrubbed(UNPRINTABLE_FRAGMENT, "unprintable")).toBe(UNPRINTABLE_RESULT);
        });
      });
    });
  }
});
