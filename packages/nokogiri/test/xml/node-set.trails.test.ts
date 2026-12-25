import { expect, it } from "vitest";
import { XML } from "../../lib/index.js";

it("compares node sets that hold namespaces", () => {
  const doc = XML.Document.parse("<a xmlns:x='u'><b/></a>");
  const set = doc.xpath("//namespace::*");

  expect(set.length).toBe(4);
  expect(set.equals(set)).toBe(true);
  expect(set.equals(doc.xpath("//namespace::*"))).toBe(false);
  expect(set.equals(set.toA())).toBe(false);
});
