import { describe, expect, it, vi } from "vitest";
import { rbModName } from "@blazetrails/ruby-compat/object";

import { Loofah } from "../../../lib/loofah.js";
import { LOOFAH_HTML_DOCUMENT_CLASSES, LOOFAH_HTML_DOCUMENT_FRAGMENT_CLASSES } from "../helper.js";

type Scrubbable = { scrubBang(scrubber: unknown): unknown };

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

const BREAKPOINT_CASES: [string, string, string][] = [
  ["splits a paragraph at a double line break", "<p>a<br><br>b</p>", "<p>a</p><p>b</p>"],
  ["splits self-closing line breaks", "<p>a<br/><br/>b</p>", "<p>a</p><p>b</p>"],
  ["ignores a space between the line breaks", "<p>a<br> <br>b</p>", "<p>a</p><p>b</p>"],
  ["ignores a newline between the line breaks", "<p>a<br>\n<br>b</p>", "<p>a</p><p>b</p>"],
  [
    "ignores mixed whitespace between the line breaks",
    "<p>a<br>\t \r\n <br>b</p>",
    "<p>a</p><p>b</p>",
  ],
  ["keeps whitespace inside the surrounding text", "<p>a <br><br> b</p>", "<p>a </p><p> b</p>"],
  [
    "keeps newlines inside the surrounding text",
    "<p>a\nb<br><br>c\nd</p>",
    "<p>a\nb</p><p>c\nd</p>",
  ],
  [
    "keeps inline elements and comments",
    "<p>x <b>y</b><!-- c --><br><br><i>z</i> w</p>",
    "<p>x <b>y</b><!-- c --></p><p><i>z</i> w</p>",
  ],
  [
    "keeps a trailing single line break after a double line break",
    "<p>a<br><br>b<br></p>",
    "<p>a</p><p>b<br></p>",
  ],
  [
    "splits every paragraph",
    "<p>a<br><br>b</p>text<p>c<br><br>d</p>",
    "<p>a</p><p>b</p>text<p>c</p><p>d</p>",
  ],
  [
    "splits a paragraph inside another element",
    "<div><p>a<br><br>b</p></div>",
    "<div><p>a</p><p>b</p></div>",
  ],
  [
    "splits a paragraph inside a list item",
    "<ul><li><p>a<br><br>b</p></li></ul>",
    "<ul><li><p>a</p><p>b</p></li></ul>",
  ],
  [
    "splits a nested paragraph",
    "<p>a<br><br><object><p>b<br><br>c</p></object></p>",
    "<p>a</p><p><object><p>b</p><p>c</p></object></p>",
  ],
  [
    "splits at each pair of a run of line breaks",
    "<p>a<br><br><br><br>b</p>",
    "<p>a</p><p></p><p>b</p>",
  ],
  ["keeps the odd line break of a run", "<p>a<br><br><br>b</p>", "<p>a</p><p><br>b</p>"],
  [
    "leaves an empty paragraph before a leading double line break",
    "<p><br><br>a</p>",
    "<p></p><p>a</p>",
  ],
  [
    "leaves an empty paragraph after a trailing double line break",
    "<p>a<br><br></p>",
    "<p>a</p><p></p>",
  ],
  ["does not copy the paragraph's attributes", '<p class="c">a<br><br>b</p>', "<p>a</p><p>b</p>"],
  ["leaves a paragraph without line breaks alone", "<p>a</p>", "<p>a</p>"],
  [
    "leaves whitespace in a paragraph without a double line break alone",
    "<p>a <b>b</b> <i>c</i><br></p>",
    "<p>a <b>b</b> <i>c</i><br></p>",
  ],
  ["leaves a single line break alone", "<p>a<br>b</p>", "<p>a<br>b</p>"],
  ["leaves line breaks separated by text alone", "<p>a<br>b<br>c</p>", "<p>a<br>b<br>c</p>"],
  [
    "leaves line breaks separated by a comment alone",
    "<p>a<br><!-- c --><br>b</p>",
    "<p>a<br><!-- c --><br>b</p>",
  ],
  [
    "leaves line breaks separated by a non-breaking space alone",
    "<p>a<br>&nbsp;<br>b</p>",
    "<p>a<br>&nbsp;<br>b</p>",
  ],
  [
    "leaves line breaks inside an inline element alone",
    "<p><b>a<br><br>b</b> <i>c</i></p>",
    "<p><b>a<br><br>b</b> <i>c</i></p>",
  ],
  [
    "leaves line breaks outside a paragraph alone",
    "<div>a<br><br>b</div>",
    "<div>a<br><br>b</div>",
  ],
];

const ENTITY_HACK_ATTACK =
  "<div><div>Hack attack!</div><div>&lt;script&gt;alert('evil')&lt;/script&gt;</div></div>";
const ENTITY_HACK_ATTACK_TEXT_SCRUB = "Hack attack!&lt;script&gt;alert('evil')&lt;/script&gt;";
const ENTITY_HACK_ATTACK_TEXT_SCRUB_UNESC = "Hack attack!<script>alert('evil')</script>";

const ENTITY_FRAGMENT =
  "<p>this is &lt; that &quot;&amp;&quot; the other &gt; boo&apos;ya</p><div>w00t</div>";

describe("IntegrationTestScrubbers", () => {
  describe("scrubbing shortcuts", () => {
    describe("#scrub_document", () => {
      it("is a shortcut for parse-and-scrub", () => {
        const mockDoc = Loofah.HTML4.Document.parse("");
        const scrubBang = vi.spyOn(mockDoc, "scrubBang").mockReturnValue(mockDoc);
        const parse = vi.spyOn(Loofah.HTML4.Document, "parse").mockReturnValue(mockDoc);
        try {
          Loofah.scrubDocument("string", "method");
          expect(scrubBang).toHaveBeenCalledWith("method");
        } finally {
          parse.mockRestore();
        }
      });
    });

    describe("#scrub_html4_document", () => {
      it("is a shortcut for parse-and-scrub", () => {
        const mockDoc = Loofah.HTML4.Document.parse("");
        const scrubBang = vi.spyOn(mockDoc, "scrubBang").mockReturnValue(mockDoc);
        const parse = vi.spyOn(Loofah.HTML4.Document, "parse").mockReturnValue(mockDoc);
        try {
          Loofah.scrubHtml4Document("string", "method");
          expect(scrubBang).toHaveBeenCalledWith("method");
        } finally {
          parse.mockRestore();
        }
      });
    });

    describe("#scrub_html5_document", () => {
      it("is a shortcut for parse-and-scrub", () => {
        const mockDoc = Loofah.HTML5.Document.parse("");
        const scrubBang = vi.spyOn(mockDoc, "scrubBang").mockReturnValue(mockDoc);
        const parse = vi.spyOn(Loofah.HTML5.Document, "parse").mockReturnValue(mockDoc);
        try {
          Loofah.scrubHtml5Document("string", "method");
          expect(scrubBang).toHaveBeenCalledWith("method");
        } finally {
          parse.mockRestore();
        }
      });
    });

    describe("#scrub_fragment", () => {
      it("is a shortcut for parse-and-scrub", () => {
        const mockDoc = Loofah.HTML4.DocumentFragment.parse("");
        const scrubBang = vi.spyOn(mockDoc, "scrubBang").mockReturnValue(mockDoc);
        const parse = vi.spyOn(Loofah.HTML4.DocumentFragment, "parse").mockReturnValue(mockDoc);
        try {
          Loofah.scrubFragment("string", "method");
          expect(scrubBang).toHaveBeenCalledWith("method");
        } finally {
          parse.mockRestore();
        }
      });
    });

    describe("#scrub_html4_fragment", () => {
      it("is a shortcut for parse-and-scrub", () => {
        const mockDoc = Loofah.HTML4.DocumentFragment.parse("");
        const scrubBang = vi.spyOn(mockDoc, "scrubBang").mockReturnValue(mockDoc);
        const parse = vi.spyOn(Loofah.HTML4.DocumentFragment, "parse").mockReturnValue(mockDoc);
        try {
          Loofah.scrubHtml4Fragment("string", "method");
          expect(scrubBang).toHaveBeenCalledWith("method");
        } finally {
          parse.mockRestore();
        }
      });
    });

    describe("#scrub_html5_fragment", () => {
      it("is a shortcut for parse-and-scrub", () => {
        const mockDoc = Loofah.HTML5.DocumentFragment.parse("");
        const scrubBang = vi.spyOn(mockDoc, "scrubBang").mockReturnValue(mockDoc);
        const parse = vi.spyOn(Loofah.HTML5.DocumentFragment, "parse").mockReturnValue(mockDoc);
        try {
          Loofah.scrubHtml5Fragment("string", "method");
          expect(scrubBang).toHaveBeenCalledWith("method");
        } finally {
          parse.mockRestore();
        }
      });
    });
  });

  describe.each(
    LOOFAH_HTML_DOCUMENT_CLASSES.map((klass) => ({ context: rbModName(klass), klass })),
  )("$context", ({ klass }) => {
    const isHtml5 = () => (klass as unknown) === Loofah.HTML5.Document;

    const scrubbed = (fragment: string, method: string) => {
      const doc = klass.parse(`<html><body>${fragment}</body></html>`);
      const result = doc.scrubBang(method);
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

        for (const [description, input, expected] of BREAKPOINT_CASES) {
          it(description, () => {
            const doc = klass.parse(`<html><body>${input}</body></html>`);
            doc.scrubBang("double-breakpoint");
            const expectedDoc = klass.parse(`<html><body>${expected}</body></html>`);

            expect(doc.xpath("/html/body").innerHtml()).toBe(
              expectedDoc.xpath("/html/body").innerHtml(),
            );
          });
        }

        it("replaces double line breaks only inside the scrubbed paragraph", () => {
          const doc = klass.parse("<html><body><p>a<br><br>b</p><p>c<br><br>d</p></body></html>");
          (doc.atCss("p") as never as Scrubbable).scrubBang("double-breakpoint");

          expect(doc.xpath("/html/body").innerHtml().replaceAll("\n", "")).toBe(
            "<p>a</p><p>b</p><p>c<br><br>d</p>",
          );
        });

        it("replaces double line breaks only inside the scrubbed node", () => {
          const doc = klass.parse(
            "<html><body><div><p>a<br><br>b</p></div><p>c<br><br>d</p></body></html>",
          );
          (doc.atCss("div") as never as Scrubbable).scrubBang("double-breakpoint");

          expect(doc.xpath("/html/body").innerHtml().replaceAll("\n", "")).toBe(
            "<div><p>a</p><p>b</p></div><p>c<br><br>d</p>",
          );
        });
      });
    });

    describe("#text", () => {
      it("leave behind only inner text with html entities still escaped", () => {
        const doc = klass.parse(`<html><body>${ENTITY_HACK_ATTACK}</body></html>`);
        const result = doc.text();

        expect(result).toBe(ENTITY_HACK_ATTACK_TEXT_SCRUB);
      });

      describe("with encode_special_chars => false", () => {
        it("leave behind only inner text with html entities unescaped", () => {
          const doc = klass.parse(`<html><body>${ENTITY_HACK_ATTACK}</body></html>`);
          const result = doc.text({ encodeSpecialChars: false });

          expect(result).toBe(ENTITY_HACK_ATTACK_TEXT_SCRUB_UNESC);
        });
      });

      describe("with encode_special_chars => true", () => {
        it("leave behind only inner text with html entities still escaped", () => {
          const doc = klass.parse(`<html><body>${ENTITY_HACK_ATTACK}</body></html>`);
          const result = doc.text({ encodeSpecialChars: true });

          expect(result).toBe(ENTITY_HACK_ATTACK_TEXT_SCRUB);
        });
      });
    });

    describe("#to_s", () => {
      it("generate HTML", () => {
        const doc = klass.parse(
          "<html><head><title>quux</title></head><body><div>foo</div></body></html>",
        );
        const string = doc.toString();

        expect(doc.xpath("/html").first()).not.toBeNull();
        expect(doc.xpath("/html/head").first()).not.toBeNull();
        expect(doc.xpath("/html/body").first()).not.toBeNull();

        // eslint-disable-next-line vitest/no-conditional-in-test -- mirrors test_scrubbers.rb:342
        if (isHtml5()) {
          // eslint-disable-next-line vitest/no-conditional-expect
          expect(string).not.toMatch(/<!DOCTYPE/);
        } else {
          // eslint-disable-next-line vitest/no-conditional-expect
          expect(string).toMatch(/<!DOCTYPE/);
        }

        expect(string).toMatch(/<html>/);
        expect(string).toMatch(/<head>/);
        expect(string).toMatch(/<body>/);
      });
    });

    describe("#serialize", () => {
      it("generate HTML", () => {
        const doc = klass.parse(
          "<html><head><title>quux</title></head><body><div>foo</div></body></html>",
        );
        const string = doc.serialize();

        expect(doc.xpath("/html").first()).not.toBeNull();
        expect(doc.xpath("/html/head").first()).not.toBeNull();
        expect(doc.xpath("/html/body").first()).not.toBeNull();

        // eslint-disable-next-line vitest/no-conditional-in-test -- mirrors test_scrubbers.rb:363
        if (isHtml5()) {
          // eslint-disable-next-line vitest/no-conditional-expect
          expect(string).not.toMatch(/<!DOCTYPE/);
        } else {
          // eslint-disable-next-line vitest/no-conditional-expect
          expect(string).toMatch(/<!DOCTYPE/);
        }

        expect(string).toMatch(/<html>/);
        expect(string).toMatch(/<head>/);
        expect(string).toMatch(/<body>/);
      });
    });

    describe("Node", () => {
      describe("#scrub!", () => {
        it("only scrub subtree", () => {
          const xml = klass.parse(`<html><body>
  <div class='scrub'>
    <script>I should be removed</script>
  </div>
  <div class='noscrub'>
    <script>I should remain</script>
  </div>
</body></html>
`);
          const node = xml.atCss("div.scrub") as never as Scrubbable;
          node.scrubBang("prune");

          expect(xml.toString()).toMatch(/I should remain/);
          expect(xml.toString()).not.toMatch(/I should be removed/);
        });
      });
    });

    describe("NodeSet", () => {
      describe("#scrub!", () => {
        it("only scrub subtrees", () => {
          const xml = klass.parse(`<html><body>
  <div class='scrub'>
    <script>I should be removed</script>
  </div>
  <div class='noscrub'>
    <script>I should remain</script>
  </div>
  <div class='scrub'>
    <script>I should also be removed</script>
  </div>
</body></html>
`);
          const nodeSet = xml.css("div.scrub");

          expect(nodeSet.length).toBe(2);
          (nodeSet as never as Scrubbable).scrubBang("prune");

          expect(xml.toString()).toMatch(/I should remain/);
          expect(xml.toString()).not.toMatch(/I should be removed/);
          expect(xml.toString()).not.toMatch(/I should also be removed/);
        });
      });
    });
  });

  describe.each(
    LOOFAH_HTML_DOCUMENT_FRAGMENT_CLASSES.map((klass) => ({ context: rbModName(klass), klass })),
  )("$context", ({ klass }) => {
    const scrubbed = (fragment: string, method: string) => {
      const doc = klass.parse(`<div>${fragment}</div>`);
      const result = doc.scrubBang(method);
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

      describe(":double_breakpoint", () => {
        it("replaces double line breaks with paragraph tags", () => {
          const doc = klass.parse(BREAKPOINT_FRAGMENT);
          const result = doc.scrubBang("double-breakpoint");

          expect(doc.toHtml().replaceAll("\n", "")).toBe(BREAKPOINT_RESULT);
          expect(result).toBe(doc);
        });

        for (const [description, input, expected] of BREAKPOINT_CASES) {
          it(description, () => {
            const doc = klass.parse(input);
            doc.scrubBang("double-breakpoint");

            expect(doc.toHtml()).toBe(klass.parse(expected).toHtml());
          });
        }
      });
    });

    describe("#text", () => {
      it("leave behind only inner text with html entities still escaped", () => {
        const doc = klass.parse(`<div>${ENTITY_HACK_ATTACK}</div>`);
        const result = doc.text();

        expect(result).toBe(ENTITY_HACK_ATTACK_TEXT_SCRUB);
      });

      describe("with encode_special_chars => false", () => {
        it("leave behind only inner text with html entities unescaped", () => {
          const doc = klass.parse(`<div>${ENTITY_HACK_ATTACK}</div>`);
          const result = doc.text({ encodeSpecialChars: false });

          expect(result).toBe(ENTITY_HACK_ATTACK_TEXT_SCRUB_UNESC);
        });
      });

      describe("with encode_special_chars => true", () => {
        it("leave behind only inner text with html entities still escaped", () => {
          const doc = klass.parse(`<div>${ENTITY_HACK_ATTACK}</div>`);
          const result = doc.text({ encodeSpecialChars: true });

          expect(result).toBe(ENTITY_HACK_ATTACK_TEXT_SCRUB);
        });
      });
    });

    describe("#to_s", () => {
      it("not remove entities", () => {
        const string = klass.parse(ENTITY_FRAGMENT).toString();

        expect(string).toMatch(/this is &lt;/);
      });
    });

    describe("Node", () => {
      describe("#scrub!", () => {
        it("only scrub subtree", () => {
          const xml = klass.parse(`<div class='scrub'>
  <script>I should be removed</script>
</div>
<div class='noscrub'>
  <script>I should remain</script>
</div>
`);
          const node = xml.atCss("div.scrub") as never as Scrubbable;
          node.scrubBang("prune");

          expect(xml.toString()).toMatch(/I should remain/);
          expect(xml.toString()).not.toMatch(/I should be removed/);
        });
      });
    });

    describe("NodeSet", () => {
      describe("#scrub!", () => {
        it("only scrub subtrees", () => {
          const xml = klass.parse(`<div class='scrub'>
  <script>I should be removed</script>
</div>
<div class='noscrub'>
  <script>I should remain</script>
</div>
<div class='scrub'>
  <script>I should also be removed</script>
</div>
`);
          const nodeSet = xml.css("div.scrub");

          expect(nodeSet.length).toBe(2);
          (nodeSet as never as Scrubbable).scrubBang("prune");

          expect(xml.toString()).toMatch(/I should remain/);
          expect(xml.toString()).not.toMatch(/I should be removed/);
          expect(xml.toString()).not.toMatch(/I should also be removed/);
        });
      });
    });
  });
});
