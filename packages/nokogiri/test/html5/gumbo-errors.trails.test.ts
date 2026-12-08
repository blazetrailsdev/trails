import { describe, expect, it } from "vitest";
import "../../lib/index.js";
import { HTML5 } from "../../lib/namespaces.js";

const errors = (html: string) =>
  HTML5.parse(html, null, null, { maxErrors: 10 }).errors.map((e) => String(e));

describe("gumbo caret diagnostics", () => {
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
});
