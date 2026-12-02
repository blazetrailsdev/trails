import { describe, it, expect } from "vitest";
import { XmlDocument } from "../../lib/xml/document.js";
import type { XmlNode } from "../../lib/xml/node.js";
import type { Namespace } from "../../lib/xml/namespace.js";

describe("TestC14N", () => {
  it("exclude block params", () => {
    const xml = "<a><b></b></a>";
    const doc = XmlDocument.parse(xml);

    const list: [XmlNode | Namespace, XmlNode | null][] = [];
    doc.canonicalize(null, null, null, (node, parent) => {
      list.push([node, parent]);
      return true;
    });
    expect(list.flat().map((x) => (x ? (x as XmlNode).name : x))).toEqual([
      "a",
      "document",
      "document",
      null,
      "b",
      "a",
      "a",
      "document",
    ]);
  });

  it("exclude block true", () => {
    const xml = "<a><b></b></a>";
    const doc = XmlDocument.parse(xml);

    const c14n = doc.canonicalize(null, null, null, (_node, _parent) => true);
    expect(c14n).toBe(xml);
  });

  it("exclude block false", () => {
    const xml = "<a><b></b></a>";
    const doc = XmlDocument.parse(xml);

    const c14n = doc.canonicalize(null, null, null, (_node, _parent) => false);
    expect(c14n).toBe("");
  });

  it("exclude block nil", () => {
    const xml = "<a><b></b></a>";
    const doc = XmlDocument.parse(xml);

    const c14n = doc.canonicalize(null, null, null, (_node, _parent) => null);
    expect(c14n).toBe("");
  });

  it("exclude block object", () => {
    const xml = "<a><b></b></a>";
    const doc = XmlDocument.parse(xml);

    const c14n = doc.canonicalize(null, null, null, (_node, _parent) => ({}));
    expect(c14n).toBe(xml);
  });
});
