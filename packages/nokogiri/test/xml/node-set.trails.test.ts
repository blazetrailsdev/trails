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

it("initialize pushes each node once, yields itself, and document is writable", () => {
  const doc = XML.Document.parse("<a><b/></a>");
  const root = doc.xpath("/a").first()!;
  expect(new XML.NodeSet(doc, [root, root]).length).toBe(1);
  let yielded: unknown;
  const set = new XML.NodeSet(doc, [root], (s) => (yielded = s.push(root.children.first()!)));
  expect(yielded).toBe(set);
  expect(set.length).toBe(2);
  expect(doc.xpath("//b", "//a", "//b").map((node) => node.name)).toEqual(["b", "a"]);
  const other = XML.Document.parse("<c/>");
  set.document = other;
  expect(set.document).toBe(other);
  expect(() => set.push(1 as never)).toThrow(
    "node must be a Nokogiri::XML::Node or Nokogiri::XML::Namespace",
  );
});

it("holds a reparented node at the pointer it was pushed with", () => {
  const doc = XML.Document.parse("<r><a/></r>");
  const a = doc.xpath("//a").first()!;
  const set = doc.xpath("//a");
  const pushed = new XML.NodeSet(doc, [a]);
  XML.Document.parse("<o/>").root!.addChild(a);
  expect(pushed.delete(a)).toBeNull();
  expect(set.delete(a)).toBeNull();
  expect(set.push(a).length).toBe(2);
  expect(set.delete(a)).toBe(a);
  expect(set.length).toBe(1);
});
