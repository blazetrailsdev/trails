import { compileJs } from "@blazetrails/tse-compiler";
import { describe, it, expect } from "vitest";
import "../../../lib/base.js";
import { TSE } from "../../../lib/template/handlers/tse.js";

const tse = new TSE();
const translateLocation = tse.translateLocation.bind(tse);
const firstColumnOf = (source: string, compiled: string, errorColumn: number) =>
  translateLocation(
    {
      snippet: compiled,
      firstLineno: 1,
      lastLineno: 1,
      firstColumn: errorColumn,
      lastColumn: errorColumn + 1,
      scriptLines: [compiled],
    },
    { lineno: 1 },
    source,
  )?.firstColumn;

describe("findOffset", () => {
  it("returns the source-line column for a CODE token matched in compiled output", () => {
    const compiled = "_ob.append( name );";
    expect(firstColumnOf("<%= name %>", compiled, compiled.indexOf("name"))).toBe(4);
  });

  it("counts a `<%%` OPEN token at its own width", () => {
    const compiled = '_ob.safeAppend("a <% b %> "); _ob.append( x );';
    expect(firstColumnOf("a <%% b %> <%= x %>", compiled, compiled.indexOf("x )"))).toBe(15);
  });
});

describe("translateLocation", () => {
  it("mutates and returns the spot on success", () => {
    const source = "line1\n<%= value %>\n";
    const spot = {
      snippet: "_ob.append( value );",
      firstLineno: 2,
      lastLineno: 2,
      firstColumn: 12,
      lastColumn: 17,
      scriptLines: ["line1\n", "_ob.append( value );"],
    };
    const out = translateLocation(spot, { lineno: 2 }, source);
    expect(out).toBe(spot);
    expect(out!.firstColumn).toBe(4);
    expect(out!.scriptLines).toEqual(["line1\n", "<%= value %>\n"]);
  });

  it("translates an error raised on a block-expression line to its template column", () => {
    const source = "<ul>\n<%= boom(items, (item) => { %>\n<li><%= item %></li>\n<% }) %>\n</ul>\n";
    const snippet = compileJs(source).code.split("\n")[1];
    const firstColumn = snippet.indexOf("boom");
    const spot = {
      snippet,
      firstLineno: 2,
      lastLineno: 2,
      firstColumn,
      lastColumn: firstColumn + 4,
      scriptLines: compileJs(source).code.split(/(?<=\n)/),
    };
    const out = translateLocation(spot, { lineno: 2 }, source);
    expect(out).not.toBeNull();
    expect(out!.firstColumn).toBe(4);
    expect(out!.lastColumn).toBe(8);
  });

  it("returns null when the backtrace line exceeds source line count", () => {
    expect(
      translateLocation(
        { snippet: "x", firstLineno: 1, lastLineno: 1, firstColumn: 0, lastColumn: 0 },
        { lineno: 5 },
        "only\none\n",
      ),
    ).toBeNull();
  });

  it("returns null when find_offset throws LocationParsingError", () => {
    expect(
      translateLocation(
        { snippet: "no-match", firstLineno: 1, lastLineno: 1, firstColumn: 0, lastColumn: 0 },
        { lineno: 1 },
        "<%= x %>",
      ),
    ).toBeNull();
  });
});

describe("call", () => {
  it("strips a leading encoding tag before compiling", () => {
    const template = { type: "text/html", format: ":html" };
    const tagged = tse.call(template, "<%# encoding: UTF-8 %>  hello é");
    expect(tagged).toBe(tse.call(template, "hello é"));
    expect(tagged).not.toContain("encoding");
  });
});

describe("validEncoding", () => {
  it("re-reads the source in the encoding its tag names", () => {
    const template = { type: "text/html", format: ":html" };
    expect(tse.call(template, "<%# encoding: ISO-8859-1 %>é")).toBe(tse.call(template, "Ã©"));
  });

  it("raises WrongEncodingError when the source is invalid in the tagged encoding", () => {
    const template = { type: "text/html", format: ":html" };
    expect(() => tse.call(template, "<%# encoding: Shift_JIS %>\u0080")).toThrow(
      "Your template was not saved as valid Shift_JIS",
    );
  });
});
