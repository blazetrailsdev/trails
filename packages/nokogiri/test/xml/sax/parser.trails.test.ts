import { StringIO } from "@blazetrails/ruby-compat";
import { expect, it } from "vitest";

import { Document } from "../../../lib/xml/sax/document.js";
import { Parser } from "../../../lib/xml/sax/parser.js";

it("calls back in document order for an IO of a UTF-8 string with no xml decl", () => {
  const xml = '<items><item type="a">on\u00e9</item><item type="b">two</item></items>';
  let saxResult = "";
  class Handler extends Document {
    override startElement(name: string, attrs: ReadonlyArray<[string, string]>) {
      saxResult += `<${name}${attrs.map(([k, v]) => ` ${k}="${v}"`).join("")}>`;
    }
    override characters(text: string) {
      saxResult += text;
    }
    override endElement(name: string) {
      saxResult += `</${name}>`;
    }
  }
  new Parser(new Handler()).parse(new StringIO(xml));
  expect(saxResult).toBe(xml);
});
