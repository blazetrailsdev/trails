import { describe, expect, it } from "vitest";
import { HTML4, Nokogiri } from "../../lib/index.js";
import type { ElementDescription as Description } from "../../lib/html4/element-description.js";

const { ElementDescription } = HTML4;

describe("TestElementDescription", () => {
  it("fetch nonexistent", () => {
    expect(ElementDescription.get("foo")).toBeNull();
  });

  it("fetch element description", () => {
    const desc = ElementDescription.get("a");
    expect(desc).toBeTruthy();
    expect(desc).toBeInstanceOf(ElementDescription);
  });

  it("name", () => {
    expect(ElementDescription.get("a")!.name).toBe("a");
  });

  it("implied start tag?", () => {
    expect(ElementDescription.get("a")!.isImpliedStartTag()).toBe(false);
  });

  it("implied end tag?", () => {
    expect(ElementDescription.get("a")!.isImpliedEndTag()).toBe(false);
    expect(ElementDescription.get("p")!.isImpliedEndTag()).toBe(true);
  });

  it("save end tag?", () => {
    expect(ElementDescription.get("a")!.isSaveEndTag()).toBe(false);
    expect(ElementDescription.get("br")!.isSaveEndTag()).toBe(true);
  });

  it("empty?", () => {
    expect(ElementDescription.get("br")!.isEmpty()).toBe(true);
    expect(ElementDescription.get("a")!.isEmpty()).toBe(false);
  });

  it("deprecated?", () => {
    expect(ElementDescription.get("applet")!.isDeprecated()).toBe(true);
    expect(ElementDescription.get("br")!.isDeprecated()).toBe(false);
  });

  it("inline?", () => {
    expect(ElementDescription.get("strong")!.isInline()).toBe(true);
    expect(ElementDescription.get("div")!.isInline()).toBe(false);
  });

  it("block?", () => {
    const element = ElementDescription.get("a")!;
    expect(element.isBlock()).toBe(!element.isInline());
  });

  it("description", () => {
    expect(ElementDescription.get("a")!.description).toBeTruthy();
  });

  it("subelements", () => {
    const subElements = ElementDescription.get("body")!.subElements;
    expect(subElements.length).toBe(0);
  });

  it("default sub element", () => {
    const subElement = ElementDescription.get("body")!.defaultSubElement;
    expect(subElement).toBeNull();
  });

  // BLOCKED: nokogiri-html4-document
  it.skip("null default sub element", () => {
    const doc = (
      Nokogiri as unknown as {
        HTML4(string: string): { root: { description: Description } };
      }
    ).HTML4("foo");

    expect(() => doc.root.description.defaultSubElement).not.toThrow();
  });

  it("optional attributes", () => {
    const attrs = ElementDescription.get("table")!.optionalAttributes;
    expect(attrs).toBeTruthy();
  });

  it("deprecated attributes", () => {
    const attrs = ElementDescription.get("table")!.deprecatedAttributes;
    expect(attrs).toBeTruthy();
    expect(attrs.length).toBe(0);
  });

  it("required attributes", () => {
    const attrs = ElementDescription.get("table")!.requiredAttributes;
    expect(attrs).toBeTruthy();
    expect(attrs.length).toBe(0);
  });

  it("inspect", () => {
    const desc = ElementDescription.get("input")!;
    expect(desc.inspect()).toMatch(desc.name!);
  });

  it("to s", () => {
    const desc = ElementDescription.get("input")!;
    expect(desc.toString()).toMatch(desc.name!);
  });
});
