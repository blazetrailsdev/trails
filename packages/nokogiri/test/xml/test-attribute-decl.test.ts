import { beforeEach, describe, expect, it } from "vitest";
import { NoMethodError, rbFSend, rbInspect } from "@blazetrails/ruby-compat";
import { rbObjId } from "@blazetrails/ruby-compat/object";
import "../../lib/index.js";
import { AttributeDecl } from "../../lib/xml/attribute-decl.js";
import { Document } from "../../lib/xml/document.js";
import type { NodeSet } from "../../lib/xml/node-set.js";

describe("TestAttributeDecl", () => {
  let attrs: NodeSet;
  let attrDecl: AttributeDecl;

  beforeEach(() => {
    const xml = Document.parse(`<?xml version="1.0"?><?TEST-STYLE PIDATA?>
<!DOCTYPE staff SYSTEM "staff.dtd" [
   <!ATTLIST br width CDATA "0">
   <!ATTLIST a width CDATA "0">
   <!ATTLIST payment type (check|cash) "cash">
]>
<root />
`);
    attrs = xml.internalSubset!.children;
    attrDecl = attrs.first() as unknown as AttributeDecl;
  });

  it("inspect", () => {
    expect(attrDecl.inspect()).toBe(
      `#<Nokogiri::XML::AttributeDecl:0x${rbObjId(attrDecl).toString(16)} ${rbInspect(attrDecl.toString())}>`,
    );
  });

  it("type", () => {
    expect(attrDecl.type).toBe(16);
  });

  it("class", () => {
    expect(attrDecl.constructor).toBe(AttributeDecl);
  });

  it("content", () => {
    expect(() => rbFSend(attrDecl, "content")).toThrow(NoMethodError);
  });

  it("attributes", () => {
    expect(() => rbFSend(attrDecl, "attributes")).toThrow(NoMethodError);
  });

  it("namespace", () => {
    expect(() => rbFSend(attrDecl, "namespace")).toThrow(NoMethodError);
  });

  it("namespace_definitions", () => {
    expect(() => rbFSend(attrDecl, "namespaceDefinitions")).toThrow(NoMethodError);
  });

  it("line", () => {
    expect(() => rbFSend(attrDecl, "line")).toThrow(NoMethodError);
  });

  it("line=", () => {
    expect(() => rbFSend(attrDecl, "line=", 1)).toThrow(NoMethodError);
  });

  it("attribute_type", () => {
    expect(attrDecl.attributeType).toBe(1);
  });

  it("default", () => {
    expect(attrDecl.default).toBe("0");
    expect((attrs.toA()[1] as unknown as AttributeDecl).default).toBe("0");
  });

  it("enumeration", () => {
    expect(attrDecl.enumeration).toEqual([]);
    expect((attrs.toA()[2] as unknown as AttributeDecl).enumeration).toEqual(["check", "cash"]);
  });
});
