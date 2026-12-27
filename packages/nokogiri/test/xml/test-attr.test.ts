import { describe, expect, it } from "vitest";
import { NoMethodError, rbFSend } from "@blazetrails/ruby-compat";
import { XML } from "../../lib/index.js";

describe("TestAttr", () => {
  it("line", () => {
    const xml = XML.Document.parse('<root>\n  <child foo="bar"/>\n</root>\n');
    const attr = xml.atCss("child")!.attributeNodes[0];

    expect(attr.line).toBe(2);
  });

  it("line=", () => {
    const attr = XML.Document.parse("<root foo='bar'/>").root!.attributeNodes[0];

    expect(() => rbFSend(attr, "line=", 1)).toThrow(NoMethodError);
  });
});
