import { StringIO } from "@blazetrails/ruby-compat";
import { expect, it } from "vitest";
import { SAX } from "../../../lib/index.js";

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
