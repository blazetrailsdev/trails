import { StringIO } from "@blazetrails/ruby-compat";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { describe, expect, it, vi } from "vitest";
import { SAX } from "../../../lib/index.js";
import type { ParserContext } from "../../../lib/xml/sax/parser-context.js";

it("calls back in document order for an IO of a UTF-8 string with no xml decl", () => {
  const xml = "<items><item>on\u00e9</item><item>two</item></items>";
  let saxResult = "";
  const document = Object.assign(new SAX.Document(), {
    startElement: (name: string) => (saxResult += `<${name}>`),
    characters: (text: string) => (saxResult += text),
    endElement: (name: string) => (saxResult += `</${name}>`),
  });
  new SAX.Parser(document).parse(new StringIO(xml));
  expect(saxResult).toBe(xml);
});

describe("Parser#parseFile with external entities", () => {
  const files = {
    "a.txt": "hello",
    "a b.txt": "sp",
    "sub/n.xml": "<n>&e;</n>",
    "sub/deep.ent": '<!ENTITY z SYSTEM "z.txt">',
    "sub/z.txt": "zed",
  };

  async function parse(subset: string, body: string, replaceEntities: boolean): Promise<unknown[]> {
    const dir = await Dir.mktmpdir();
    await Dir.mkdir(`${dir}/sub`);
    for (const [name, content] of Object.entries(files)) File.write(`${dir}/${name}`, content);
    const source = `<!DOCTYPE r [${subset.replaceAll("$DIR", dir)}]><r>${body}</r>`;
    File.write(`${dir}/doc.xml`, source);

    const events: unknown[] = [];
    const document = Object.assign(new SAX.Document(), {
      characters: (text: string) => events.push(text),
      reference: (name: string, content: string | null) => events.push([name, content]),
    });
    const block = (ctx: ParserContext) => (ctx.replaceEntities = replaceEntities);
    await new SAX.Parser(document).parseFile(`${dir}/doc.xml`, null, block);
    return events;
  }

  it.each([
    ["a file, at each reference", '<!ENTITY e SYSTEM "a.txt">', "&e;-&e;", ["hello", "-", "hello"]],
    ["an absolute path", '<!ENTITY e SYSTEM "$DIR/a.txt">', "&e;", ["hello"]],
    ["a file URL", '<!ENTITY e SYSTEM "file://$DIR/a.txt">', "&e;", ["hello"]],
    ["an escaped file URL", '<!ENTITY e SYSTEM "file://$DIR/a%20b.txt">', "&e;", ["sp"]],
    ["a localhost file URL", '<!ENTITY e SYSTEM "file://localhost$DIR/a%20b.txt">', "&e;", ["sp"]],
    ["an escaped system id", '<!ENTITY e SYSTEM "a%20b.txt">', "&e;", ["sp"]],
    [
      "an entity another entity refers to",
      '<!ENTITY e SYSTEM "a.txt"><!ENTITY n SYSTEM "sub/n.xml">',
      "&n;",
      ["hello"],
    ],
    [
      "an entity a parameter entity declares, against that entity's path",
      '<!ENTITY % p SYSTEM "sub/deep.ent"> %p;',
      "&z;",
      ["zed"],
    ],
    [
      "past a missing file",
      '<!ENTITY m SYSTEM "nope.txt"><!ENTITY e SYSTEM "a.txt">',
      "&m;-&e;",
      ["-", "hello"],
    ],
  ])("resolves %s", async (_name, subset, body, expected) => {
    expect(await parse(subset, body, true)).toEqual(expected);
  });

  it("reads no entity file when replace_entities is false", async () => {
    using binread = vi.spyOn(File, "binreadAsync");
    const events = await parse('<!ENTITY e SYSTEM "a.txt">', "&e;-&e;", false);
    expect(events).toEqual([["e", null], "-", ["e", null]]);
    expect(binread.mock.calls.map(([name]) => File.basename(name as string))).toEqual(["doc.xml"]);
  });

  it("does not fetch a network entity", async () => {
    using binread = vi.spyOn(File, "binreadAsync");
    using fetch = vi.spyOn(globalThis, "fetch");
    expect(await parse('<!ENTITY e SYSTEM "http://127.0.0.1:9/x">', "&e;-", true)).toEqual(["-"]);
    expect(fetch).not.toHaveBeenCalled();
    const names = binread.mock.calls.map(([name]) => File.basename(name as string));
    expect(new Set(names)).toEqual(new Set(["doc.xml"]));
  });
});
