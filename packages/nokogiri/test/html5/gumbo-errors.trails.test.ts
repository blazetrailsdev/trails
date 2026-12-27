import { describe, expect, it } from "vitest";
import "../../lib/index.js";
import { HTML5 } from "../../lib/namespaces.js";

const errors = (html: string) =>
  HTML5.parse(html, null, null, { maxErrors: 20 }).errors.map((e) => String(e));

const first = (html: string) => errors(html).map((e) => e.split("\n")[0]);
const firstInFragment = (html: string, context: string) =>
  new HTML5.DocumentFragment(new HTML5.Document(), html, context, { maxErrors: -1 }).errors.map(
    (e) => String(e).split("\n")[0],
  );

const BRIEF = [
  [" ERROR:", ""],
  [" isn't allowed here. Currently open tags:", " @"],
  ["Premature end of file. Currently open tags:", "EOF @"],
  ["Input contains prohibited control code point", "control"],
  ["Input contains noncharacter", "noncharacter"],
  ["Character tokens aren't legal here", "characters"],
  ["Invalid first code point of tag name", "tag name"],
  ["Expected a doctype token", "doctype"],
] as const;
const brief = (error: string) => BRIEF.reduce((e, [from, to]) => e.replace(from, to), error);

describe("gumbo caret diagnostics", () => {
  it("reads a character at an integration point as HTML content", () => {
    expect(first("<!DOCTYPE html><table><math><mi>\u0000").map(brief)).toEqual([
      "1:23: Start tag 'math' @ html, body, table.",
      "1:33: Input contains unexpected U+0000.",
      "1:33: Null bytes are not allowed in HTML5",
      "1:33: Null bytes are not allowed in HTML5",
      "1:34: EOF @ html, body, table, math, mi.",
    ]);
    expect(first("<!DOCTYPE html><svg></body><desc>x").map(brief)).toEqual([
      "1:21: End tag 'body' @ html, body, svg.",
      "1:21: End tag 'body' @ html, body, svg.",
      "1:34: characters",
      "1:35: EOF @ html, body, svg, desc.",
    ]);
  });

  it("bounds table scope at a template, and reprocesses an end tag in foreign content", () => {
    expect(HTML5.parse("<table><tr><td><template><tr></tr><colgroup>").toHtml()).toBe(
      "<html><head></head><body><table><tbody><tr><td><template><tr></tr></template></td></tr></tbody></table></body></html>",
    );
    expect(firstInFragment("<select></html>", "tbody").map(brief)).toEqual([
      "1:1: Start tag 'select' @ html.",
      "1:9: End tag 'html' @ html, select.",
      "1:16: EOF @ html, select.",
    ]);
    expect(first("<!DOCTYPE html><p><b></p></br>").map(brief)).toEqual([
      "1:22: End tag 'p' @ html, body, p, b.",
      "1:26: End tag 'br' @ html, body.",
      "1:31: EOF @ html, body, b.",
    ]);
    expect(first("<!DOCTYPE html><math></body></div>").map(brief)).toEqual([
      "1:22: End tag 'body' @ html, body, math.",
      "1:22: End tag 'body' @ html, body, math.",
      "1:29: End tag 'div' @ html, body, math.",
      "1:29: End tag 'div' @ html, body, math.",
      "1:29: End tag 'div' @ html, body, math.",
      "1:29: End tag 'div' @ html, body, math.",
      "1:35: EOF @ html, body, math.",
    ]);
  });

  it("matches nokogiri's messages, columns and carets", () => {
    expect(errors("<!DOCTYPE html><!-->")).toEqual([
      "1:20: ERROR: Empty comment abruptly closed by '>', use '-->'.\n<!DOCTYPE html><!-->\n                   ^",
    ]);
    expect(errors(`<!DOCTYPE html PUBLIC "a'b>`)[0]).toEqual(
      `1:27: ERROR: DOCTYPE public identifier missing closing quotation mark (").\n<!DOCTYPE html PUBLIC "a'b>\n                          ^`,
    );
    expect(errors("<!DOCTYPE html><p>&#x;</p>")).toEqual([
      "1:19: ERROR: Numeric character reference '&#x' does not contain any hexadecimal digits.\n<!DOCTYPE html><p>&#x;</p>\n                  ^",
    ]);
    expect(errors("<!DOCTYPE html>\n\t<p>&#xD800;</p>")).toEqual([
      "2:11: ERROR: Numeric character reference '&#xD800;' references surrogate U+D800.\n\t<p>&#xD800;</p>\n          ^",
    ]);
  });

  it("reads the tokenizer state and counts code points", () => {
    const first = (html: string) => errors(html).map((e) => e.split("\n")[0]);
    expect(first(`<!DOCTYPE html PUBLIC "a" 'b>`)[0]).toEqual(
      "1:29: ERROR: DOCTYPE system identifier missing closing apostrophe (').",
    );
    expect(first(`<p>public "x</p><!DOCTYPE html PUBLIC 'a>`)[1]).toEqual(
      "1:41: ERROR: DOCTYPE public identifier missing closing apostrophe (').",
    );
    expect(first("<!DOCTYPE html><!--->")).toEqual([
      "1:21: ERROR: Empty comment abruptly closed by '->', use '-->'.",
    ]);
    expect(first("<!DOCTYPE html><p>\u{1F600}&#x;</p>")).toEqual([
      "1:20: ERROR: Numeric character reference '&#x' does not contain any hexadecimal digits.",
    ]);
  });

  it("records one error for each ignored end tag", () => {
    const first = (html: string) => errors(html).map((e) => e.split("\n")[0]);
    expect(first("<!DOCTYPE html></p>")).toEqual([
      "1:16: ERROR: End tag 'p' isn't allowed here. Currently open tags: .",
    ]);
    expect(first("<!DOCTYPE html></br>")).toEqual([
      "1:16: ERROR: End tag 'br' isn't allowed here. Currently open tags: html, body.",
    ]);
    expect(first("<!DOCTYPE html><p>a</p></div><table><tr><td>x</td></tr></table></span>")).toEqual(
      [
        "1:24: ERROR: End tag 'div' isn't allowed here. Currently open tags: html, body.",
        "1:64: ERROR: End tag 'span' isn't allowed here. Currently open tags: html, body.",
      ],
    );
    expect(first("<!DOCTYPE html><head></head><body></body></html>")).toEqual([]);
  });
});

describe("gumbo tree-construction errors", () => {
  it("records a premature end of file with its tag stack", () => {
    expect(errors("<!DOCTYPE html><div>")).toEqual([
      "1:21: ERROR: Premature end of file. Currently open tags: html, body, div.\n<!DOCTYPE html><div>\n                    ^",
    ]);
    expect(errors("<!DOCTYPE html><p>x")).toEqual([]);
  });

  it("records a premature end of file inside an open template", () => {
    const first = (html: string) => errors(html).map((e) => e.split("\n")[0]);
    expect(first("<!DOCTYPE html><template>")).toEqual([
      "1:26: ERROR: Premature end of file. Currently open tags: html, head, template.",
    ]);
    expect(first("<!DOCTYPE html><template><div>")).toEqual([
      "1:31: ERROR: Premature end of file. Currently open tags: html, head, template, div.",
    ]);
    expect(first("<!DOCTYPE html><div><template>")).toEqual([
      "1:31: ERROR: Premature end of file. Currently open tags: html, body, div, template.",
      "1:31: ERROR: Premature end of file. Currently open tags: html, body, div.",
    ]);
  });

  it("records a misplaced doctype", () => {
    expect(errors(`<p>public "x</p><!DOCTYPE html PUBLIC 'a>`)[2]).toEqual(
      `1:17: ERROR: This is not a legal doctype\n<p>public "x</p><!DOCTYPE html PUBLIC 'a>\n                ^`,
    );
  });

  it("records start tags gumbo rejects in body", () => {
    expect(first("<!DOCTYPE html><body><html a=b>")).toEqual([
      "1:22: ERROR: Start tag 'html' isn't allowed here. Currently open tags: html, body.",
    ]);
    expect(first("<!DOCTYPE html><p><frameset>")).toEqual([
      "1:19: ERROR: Start tag 'frameset' isn't allowed here. Currently open tags: html, body, p.",
      "1:29: ERROR: Premature end of file. Currently open tags: html, frameset.",
    ]);
    expect(first("<!DOCTYPE html><h1><h2>")).toEqual([
      "1:20: ERROR: Start tag 'h2' isn't allowed here. Currently open tags: html, body, h1.",
      "1:24: ERROR: Premature end of file. Currently open tags: html, body, h2.",
    ]);
    expect(first("<!DOCTYPE html><form><form>")).toEqual([
      "1:22: ERROR: Start tag 'form' isn't allowed here. Currently open tags: html, body, form.",
      "1:28: ERROR: Premature end of file. Currently open tags: html, body, form.",
    ]);
    expect(first("<!DOCTYPE html><button><button>")).toEqual([
      "1:24: ERROR: Start tag 'button' isn't allowed here. Currently open tags: html, body, button.",
      "1:32: ERROR: Premature end of file. Currently open tags: html, body, button.",
    ]);
    expect(first("<!DOCTYPE html><td>")).toEqual([
      "1:16: ERROR: Start tag 'td' isn't allowed here. Currently open tags: html, body.",
    ]);
  });

  it("records end tags that close past open elements", () => {
    expect(first("<!DOCTYPE html><div><b></div>")).toEqual([
      "1:24: ERROR: End tag 'div' isn't allowed here. Currently open tags: html, body, div, b.",
    ]);
    expect(first("<!DOCTYPE html><ul><li><b></li></ul>")).toEqual([
      "1:27: ERROR: End tag 'li' isn't allowed here. Currently open tags: html, body, ul, li, b.",
    ]);
    expect(first("<!DOCTYPE html><h1></h2>")).toEqual([
      "1:20: ERROR: End tag 'h2' isn't allowed here. Currently open tags: html, body, h1.",
    ]);
    expect(first("<!DOCTYPE html><form><div></form>")).toEqual([
      "1:27: ERROR: End tag 'form' isn't allowed here. Currently open tags: html, body, form, div.",
      "1:34: ERROR: Premature end of file. Currently open tags: html, body, div.",
    ]);
    expect(first("<!DOCTYPE html><div></body>")).toEqual([
      "1:21: ERROR: End tag 'body' isn't allowed here. Currently open tags: html, body, div.",
    ]);
  });

  it("records each adoption agency error", () => {
    expect(first("<!DOCTYPE html><a><a>")).toEqual([
      "1:19: ERROR: Start tag 'a' isn't allowed here. Currently open tags: html, body, a.",
      "1:22: ERROR: Premature end of file. Currently open tags: html, body, a.",
    ]);
    expect(first("<!DOCTYPE html><b><p></b>")).toEqual([
      "1:22: ERROR: End tag 'b' isn't allowed here. Currently open tags: html, body, b, p.",
    ]);
    expect(first("<!DOCTYPE html><nobr><nobr>")).toEqual([
      "1:22: ERROR: Start tag 'nobr' isn't allowed here. Currently open tags: html, body, nobr.",
      "1:28: ERROR: Premature end of file. Currently open tags: html, body, nobr.",
    ]);
  });

  it("records foster-parented tokens in a table", () => {
    expect(first("<!DOCTYPE html><table><b></table>")).toEqual([
      "1:23: ERROR: Start tag 'b' isn't allowed here. Currently open tags: html, body, table.",
    ]);
    expect(first("<!DOCTYPE html><table></div></table>")).toEqual([
      "1:23: ERROR: End tag 'div' isn't allowed here. Currently open tags: html, body, table.",
      "1:23: ERROR: End tag 'div' isn't allowed here. Currently open tags: html, body, table.",
    ]);
    expect(first("<!DOCTYPE html><table><table>")).toEqual([
      "1:23: ERROR: Start tag 'table' isn't allowed here. Currently open tags: html, body, table.",
      "1:30: ERROR: Premature end of file. Currently open tags: html, body, table.",
    ]);
    expect(first("<!DOCTYPE html><table><tr><td><b><td></table>")).toEqual([
      "1:34: ERROR: Start tag 'td' isn't allowed here. Currently open tags: html, body, table, tbody, tr, td, b.",
    ]);
    expect(first("<!DOCTYPE html><table><select><td></table>")).toEqual([
      "1:23: ERROR: Start tag 'select' isn't allowed here. Currently open tags: html, body, table.",
      "1:31: ERROR: Start tag 'td' isn't allowed here. Currently open tags: html, body, table, select.",
      "1:31: ERROR: Start tag 'td' isn't allowed here. Currently open tags: html, body, table, tbody.",
    ]);
  });

  it("records tokens after body, in framesets, in select and in foreign content", () => {
    expect(first("<!DOCTYPE html></body>x")).toEqual([
      "1:23: ERROR: Character tokens aren't legal here",
    ]);
    expect(first("<!DOCTYPE html><frameset><frameset>")).toEqual([
      "1:36: ERROR: Premature end of file. Currently open tags: html, frameset, frameset.",
    ]);
    expect(first("<!DOCTYPE html><frameset></frameset><div>")).toEqual([
      "1:37: ERROR: Start tag 'div' isn't allowed here. Currently open tags: html.",
    ]);
    expect(first("<!DOCTYPE html><select><b></select>")).toEqual([
      "1:24: ERROR: Start tag 'b' isn't allowed here. Currently open tags: html, body, select.",
    ]);
    expect(first("<!DOCTYPE html><svg><div></svg>")).toEqual([
      "1:21: ERROR: Start tag 'div' isn't allowed here. Currently open tags: html, body, svg.",
      "1:26: ERROR: End tag 'svg' isn't allowed here. Currently open tags: html, body, div.",
      "1:32: ERROR: Premature end of file. Currently open tags: html, body, div.",
    ]);
    expect(first("<!DOCTYPE html><svg><g></path></svg>")).toEqual([
      "1:24: ERROR: End tag 'path' isn't allowed here. Currently open tags: html, body, svg, g.",
      "1:24: ERROR: End tag 'path' isn't allowed here. Currently open tags: html, body, svg, g.",
      "1:31: ERROR: End tag 'svg' isn't allowed here. Currently open tags: html, body, svg, g.",
    ]);
  });

  it("records a character error at each character's source position", () => {
    expect(first("<!DOCTYPE html><table>&amp;x")).toEqual([
      "1:23: ERROR: Character tokens aren't legal here",
      "1:28: ERROR: Character tokens aren't legal here",
      "1:29: ERROR: Premature end of file. Currently open tags: html, body, table.",
    ]);
  });

  it("records null bytes", () => {
    expect(first("<!DOCTYPE html>a\u0000b")).toEqual([
      "1:17: ERROR: Input contains unexpected U+0000.",
      "1:17: ERROR: Null bytes are not allowed in HTML5",
    ]);
    expect(first("<!DOCTYPE html><table><colgroup>\u0000")).toEqual([
      "1:33: ERROR: Input contains unexpected U+0000.",
      "1:33: ERROR: Null bytes are not allowed in HTML5",
      "1:34: ERROR: Premature end of file. Currently open tags: html, body, table.",
    ]);
    expect(first("<!DOCTYPE html></body>\u0000")).toEqual([
      "1:23: ERROR: Input contains unexpected U+0000.",
      "1:23: ERROR: Null bytes are not allowed in HTML5",
      "1:23: ERROR: Null bytes are not allowed in HTML5",
    ]);
    expect(first("<!DOCTYPE html><svg>a\u0000b")).toEqual([
      "1:22: ERROR: Input contains unexpected U+0000.",
      "1:22: ERROR: Null bytes are not allowed in HTML5",
      "1:24: ERROR: Premature end of file. Currently open tags: html, body, svg.",
    ]);
    expect(first("<!DOCTYPE html><title>a\u0000b</title>")).toEqual([
      "1:24: ERROR: Input contains unexpected U+0000.",
    ]);
  });

  it("records nothing for well-formed markup", () => {
    const html =
      "<!DOCTYPE html><html><head><title>t</title></head><body><p>a<p>b<ul><li>x<li>y</ul><table><tr><td>1<td>2<tr><td>3</table><select><option>a<option>b</select><b>x</b><a href=x>y</a></body></html>";
    expect(first(html)).toEqual([]);
  });

  it("records table text, misnested formatting, ruby annotations and image", () => {
    expect(first("<!DOCTYPE html><table> x </table>")).toEqual([
      "1:23: ERROR: Character tokens aren't legal here",
      "1:24: ERROR: Character tokens aren't legal here",
      "1:25: ERROR: Character tokens aren't legal here",
    ]);
    expect(first("<!DOCTYPE html><b><i></b></i>")).toEqual([
      "1:22: ERROR: End tag 'b' isn't allowed here. Currently open tags: html, body, b, i.",
      "1:26: ERROR: End tag 'i' isn't allowed here. Currently open tags: html, body.",
    ]);
    expect(first("<!DOCTYPE html><ruby><div><rt>")).toEqual([
      "1:27: ERROR: Start tag 'rt' isn't allowed here. Currently open tags: html, body, ruby, div.",
      "1:31: ERROR: Premature end of file. Currently open tags: html, body, ruby, div, rt.",
    ]);
    expect(first("<!DOCTYPE html><image>")).toEqual([
      "1:16: ERROR: Start tag 'image' isn't allowed here. Currently open tags: html, body.",
    ]);
  });

  it("positions re-emitted, multi-code-point and dropped constructs as the lexer does", () => {
    expect(first("<!DOCTYPE html><table></")).toEqual([
      "1:25: ERROR: End of input where a tag name is expected.",
      "1:23: ERROR: Character tokens aren't legal here",
      "1:24: ERROR: Character tokens aren't legal here",
      "1:25: ERROR: Premature end of file. Currently open tags: html, body, table.",
    ]);
    expect(first("<!DOCTYPE html><table>&NotEqualTilde;x")).toEqual([
      "1:23: ERROR: Character tokens aren't legal here",
      "1:38: ERROR: Character tokens aren't legal here",
      "1:38: ERROR: Character tokens aren't legal here",
      "1:39: ERROR: Premature end of file. Currently open tags: html, body, table.",
    ]);
    expect(first("<!DOCTYPE html><table>\r\r\n x")).toEqual([
      "1:23: ERROR: Character tokens aren't legal here",
      "2:1: ERROR: Character tokens aren't legal here",
      "3:1: ERROR: Character tokens aren't legal here",
      "3:2: ERROR: Character tokens aren't legal here",
      "3:3: ERROR: Premature end of file. Currently open tags: html, body, table.",
    ]);
    expect(first("<!DOCTYPE html><svg><![CDATA[\u0000]]>")).toEqual([
      "1:30: ERROR: Null bytes are not allowed in HTML5",
      "1:34: ERROR: Premature end of file. Currently open tags: html, body, svg.",
    ]);
    expect(first("<!DOCTYPE html><frameset>a</>b<c")).toEqual([
      "1:26: ERROR: Character tokens aren't legal here",
      "1:29: ERROR: Missing end tag name.",
      "1:27: ERROR: Character tokens aren't legal here",
      "1:33: ERROR: End of input in tag.",
      "1:31: ERROR: Premature end of file. Currently open tags: html, frameset.",
    ]);
  });

  it("orders tokenizer errors against tree errors, and counts batched null bytes", () => {
    expect(first("</>&amp y")).toEqual([
      "1:3: ERROR: Missing end tag name.",
      "1:4: ERROR: Missing semicolon after character reference '&amp'.",
      "1:1: ERROR: Expected a doctype token",
    ]);
    expect(first("<!DOCTYPE html><math><![CDATA[z]]>")).toEqual([
      "1:35: ERROR: Premature end of file. Currently open tags: html, body, math.",
    ]);
    expect(first("x<!--\ufdd0-->")).toEqual([
      "1:1: ERROR: Expected a doctype token",
      "1:6: ERROR: Input contains noncharacter U+FDD0.",
    ]);
    expect(first("a\u0001b")).toEqual([
      "1:2: ERROR: Input contains prohibited control code point U+0001.",
      "1:1: ERROR: Expected a doctype token",
    ]);
    expect(first("<!DOCTYPE html></body>\u0000\u0000")).toEqual([
      "1:23: ERROR: Input contains unexpected U+0000.",
      "1:23: ERROR: Null bytes are not allowed in HTML5",
      "1:23: ERROR: Null bytes are not allowed in HTML5",
      "1:24: ERROR: Input contains unexpected U+0000.",
      "1:24: ERROR: Null bytes are not allowed in HTML5",
    ]);
  });

  it("records fragment errors against the context", () => {
    expect(firstInFragment("<td>x</td><tr><b>y</tr></b>", "table")).toEqual([
      "1:1: ERROR: Start tag 'td' isn't allowed here. Currently open tags: html, tbody.",
      "1:15: ERROR: Start tag 'b' isn't allowed here. Currently open tags: html, tbody, tr.",
      "1:18: ERROR: Character tokens aren't legal here",
      "1:24: ERROR: End tag 'b' isn't allowed here. Currently open tags: html, tbody.",
      "1:24: ERROR: End tag 'b' isn't allowed here. Currently open tags: html, tbody.",
    ]);
  });

  it.each([
    [
      "tr",
      "<table><caption><table>",
      "1:1: Start tag 'table' @ html. | 1:8: Start tag 'caption' @ html. | 1:17: Start tag 'table' @ html.",
    ],
    ["caption", "</caption>", "1:1: End tag 'caption' @ html."],
    ["caption", "</table>", "1:1: End tag 'table' @ html."],
    ["tr", "<caption>", "1:1: Start tag 'caption' @ html."],
    ["tr", "<col>", "1:1: Start tag 'col' @ html."],
    ["tr", "<tbody>", "1:1: Start tag 'tbody' @ html."],
    [
      "tbody",
      "<table><td></table><tr></tr></tbody>",
      "1:1: Start tag 'table' @ html. | 1:8: Start tag 'td' @ html. | 1:12: End tag 'table' @ html, tr, td. | 1:29: End tag 'tbody' @ html.",
    ],
    ["tr", "</table>", "1:1: End tag 'table' @ html."],
    ["td", "</td><td>", "1:1: End tag 'td' @ html. | 1:6: Start tag 'td' @ html."],
    ["td", "</tr>", "1:1: End tag 'tr' @ html."],
    [
      "tbody",
      "<b><table> x<td>",
      "1:1: Start tag 'b' @ html. | 1:4: Start tag 'table' @ html, b. | 1:11: characters | 1:12: characters | 1:13: Start tag 'td' @ html, b.",
    ],
    [
      null,
      "<!DOCTYPE html><table><tr></thead>",
      "1:27: End tag 'thead' @ html, body, table, tbody, tr. | 1:35: EOF @ html, body, table, tbody, tr.",
    ],
    [
      null,
      "<!DOCTYPE html><table><tr><td></th></thead>",
      "1:31: End tag 'th' @ html, body, table, tbody, tr, td. | 1:36: End tag 'thead' @ html, body, table, tbody, tr, td. | 1:44: EOF @ html, body, table, tbody, tr, td.",
    ],
  ])(
    "records a token whose table element is not in table scope: %s %j",
    (context, html, expected) => {
      const actual = context === null ? first(html) : firstInFragment(html, context);
      expect(actual.map(brief).join(" | ")).toBe(expected);
    },
  );

  it.each([
    [
      null,
      "<!DOCTYPE html><template><tr></table>",
      "1:30: End tag 'table' @ html, head, template. | 1:38: EOF @ html, head, template.",
    ],
    [
      "svg",
      "<table><table>",
      "1:1: Start tag 'table' @ html. | 1:8: Start tag 'table' @ html, table. | 1:8: Start tag 'table' @ html. | 1:15: EOF @ html, table.",
    ],
    [
      "div",
      "<template><td><template><th>",
      "1:29: EOF @ html, template, td, template, th. | 1:29: EOF @ html, template, td.",
    ],
    ["svg", "<input></svg>", "1:8: End tag 'svg' @ html, input. | 1:14: EOF @ html, input."],
    [
      "table",
      " <p> \n ",
      "1:1: characters | 1:2: Start tag 'p' @ html. | 1:5: characters | 1:6: characters | 2:1: characters",
    ],
  ])(
    "records the second error of a token reprocessed in another mode: %s %j",
    (context, html, expected) => {
      const actual = context === null ? first(html) : firstInFragment(html, context);
      expect(actual.map(brief).join(" | ")).toBe(expected);
    },
  );

  it.each([
    [null, "<!DOCTYPE html></></td>", "1:18: Missing end tag name. | 1:16: End tag 'td' @ ."],
    [
      null,
      "<!DOCTYPE html></>\n</><p></p></td>",
      "1:18: Missing end tag name. | 2:3: Missing end tag name. | 2:11: End tag 'td' @ html, body.",
    ],
    ["div", "<![CDATA[z]]>", "1:1: CDATA section outside foreign (SVG or MathML) content."],
    [
      "div",
      "<p aa=1 aa=2><p b b\n>",
      "1:9: Tag contains multiple attributes with the same name. | 1:19: Tag contains multiple attributes with the same name.",
    ],
    ["div", "a<\u0001", "1:3: control U+0001. | 1:3: tag name U+0001. | 1:3: control U+0001."],
    [
      "table",
      "a<\u0001",
      "1:1: characters | 1:3: control U+0001. | 1:3: tag name U+0001. | 1:3: control U+0001. | 1:2: characters | 1:3: characters",
    ],
    [null, "a\u{1FFFE}", "1:2: noncharacter U+1FFFE. | 1:1: doctype"],
    [
      "table",
      "\u{1F600}\u{1FFFE}b",
      "1:2: noncharacter U+1FFFE. | 1:1: characters | 1:2: characters | 1:3: characters",
    ],
    [
      "table",
      "<svg>\u0000<![CDATA[\u0001]]>",
      "1:1: Start tag 'svg' @ html. | 1:6: Input contains unexpected U+0000. | 1:6: Null bytes are not allowed in HTML5 | 1:16: control U+0001. | 1:20: EOF @ html, svg.",
    ],
  ])("reports every token at the lexer's start: %s %j", (context, html, expected) => {
    const actual = context === null ? first(html) : firstInFragment(html, context);
    expect(actual.map(brief).join(" | ")).toBe(expected);
  });

  it.each([
    ["table", "<td>\u0001", "1:5: control U+0001. | 1:1: Start tag 'td' @ html, tbody."],
    [null, "</p>\uFFFE", "1:5: noncharacter U+FFFE. | 1:1: doctype | 1:1: End tag 'p' @ ."],
    [
      null,
      "<style>\uFFFE",
      "1:8: noncharacter U+FFFE. | 1:1: doctype | 1:9: EOF @ html, head, style.",
    ],
    [
      "div",
      "<!DOCTYPE html>\uFFFE",
      "1:16: noncharacter U+FFFE. | 1:1: This is not a legal doctype",
    ],
    [
      "div",
      "<![CDATA[\uFFFE",
      "1:10: noncharacter U+FFFE. | 1:1: CDATA section outside foreign (SVG or MathML) content.",
    ],
    [
      "div",
      "&#1;\u0001",
      "1:5: control U+0001. | 1:1: Numeric character reference '&#1;' references prohibited control code point U+0001.",
    ],
    ["div", "&\u0001", "1:2: control U+0001. | 1:2: control U+0001."],
    [
      null,
      " &#1;",
      "1:2: Numeric character reference '&#1;' references prohibited control code point U+0001. | 1:2: doctype",
    ],
    [
      "div",
      "&#1;\r\n",
      "1:1: Numeric character reference '&#1;\r' references prohibited control code point U+0001.",
    ],
    ["div", "<\r\n", "1:2: tag name U+000A."],
    [
      null,
      "&&#1</p/>",
      "1:1: doctype | 1:2: Missing semicolon after character reference '&#1'. | 1:2: Numeric character reference '&#1' references prohibited control code point U+0001. | 1:5: End tag ends with '/>', use '>'. | 1:5: End tag 'p' @ html, body.",
    ],
    [
      "div",
      "</a&<b a=1 a=2>",
      "1:12: Tag contains multiple attributes with the same name. | 1:1: End tag contains attributes. | 1:1: End tag 'a&<b' @ html.",
    ],
    [
      "div",
      "&#1&",
      "1:1: Missing semicolon after character reference '&#1'. | 1:1: Numeric character reference '&#1' references prohibited control code point U+0001.",
    ],
  ])(
    "records an error when the lexer reads one code point ahead: %s %j",
    (context, html, expected) => {
      const actual = context === null ? first(html) : firstInFragment(html, context);
      expect(actual.map(brief).join(" | ")).toBe(expected);
    },
  );

  it.each([
    [
      null,
      "<b a=&foo;",
      "1:6: Unknown named character reference '&foo'. | 1:11: End of input in tag. | 1:1: doctype",
    ],
    [
      null,
      "<b a=&foo;>",
      "1:6: Unknown named character reference '&foo'. | 1:1: doctype | 1:12: EOF @ html, body, b.",
    ],
    [null, "&NotEqualTilde;\uFFFE", "1:16: noncharacter U+FFFE. | 1:1: doctype"],
    [null, "\n<!-->", "2:5: Empty comment abruptly closed by '>', use '-->'. | 2:6: doctype"],
    ["div", "&amp;<!-->", "1:10: Empty comment abruptly closed by '>', use '-->'."],
    [
      "svg",
      "<svg><title><![CDATA[x",
      "1:23: End of input in CDATA section. | 1:23: EOF @ html, svg, title.",
    ],
    ["div", "<script><!", "1:11: EOF @ html, script."],
    [
      "div",
      "<script>a<!\uFFFE",
      "1:12: noncharacter U+FFFE. | 1:12: noncharacter U+FFFE. | 1:13: EOF @ html, script.",
    ],
    ["textarea", "</script\uFFFE", "1:9: noncharacter U+FFFE. | 1:9: noncharacter U+FFFE."],
    [
      "div",
      "<noscript>\0\0",
      "1:11: Input contains unexpected U+0000. | 1:11: Null bytes are not allowed in HTML5 | 1:12: Input contains unexpected U+0000. | 1:12: Null bytes are not allowed in HTML5 | 1:13: EOF @ html, noscript.",
    ],
  ])("records the tokenizer's errors in the lexer's order: %s %j", (context, html, expected) => {
    const actual = context === null ? first(html) : firstInFragment(html, context);
    expect(actual.map(brief).join(" | ")).toBe(expected);
  });

  it("builds the same tree whether or not errors are recorded", () => {
    const tree = (html: string, maxErrors: number) =>
      HTML5.parse(html, null, null, { maxErrors }).at("body")!.innerHtml();
    for (const maxErrors of [0, 10]) {
      expect(tree("<!DOCTYPE html><table><tr></thead><td>x", maxErrors)).toBe(
        "<table><tbody><tr><td>x</td></tr></tbody></table>",
      );
    }
  });

  it("prints the tag stack past the depth at which parse5 indexes it", () => {
    const html = "<div>".repeat(70) + "<a><b><table><a></b></table></a></td>";
    const divs = "div, ".repeat(70);
    expect(firstInFragment(html, "div")).toEqual([
      `1:364: ERROR: Start tag 'a' isn't allowed here. Currently open tags: html, ${divs}a, b, table.`,
      `1:364: ERROR: Start tag 'a' isn't allowed here. Currently open tags: html, ${divs}a, b, table.`,
      `1:364: ERROR: Start tag 'a' isn't allowed here. Currently open tags: html, ${divs}a, b, table.`,
      `1:367: ERROR: End tag 'b' isn't allowed here. Currently open tags: html, ${divs}b, table, a.`,
      `1:367: ERROR: End tag 'b' isn't allowed here. Currently open tags: html, ${divs}b, table, a.`,
      `1:379: ERROR: End tag 'a' isn't allowed here. Currently open tags: html, ${divs}b.`,
      `1:383: ERROR: End tag 'td' isn't allowed here. Currently open tags: html, ${divs}b.`,
      `1:388: ERROR: Premature end of file. Currently open tags: html, ${divs}b.`,
    ]);
  });
});
