/* eslint-disable vitest/no-conditional-in-test, vitest/no-conditional-expect */
import { describe, expect, it } from "vitest";
import { HTML4, Nokogiri, usesLibxml } from "../../lib/index.js";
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
    expect(ElementDescription.get("a")!.isImpliedStartTag()).toBeFalsy();
  });

  it("implied end tag?", () => {
    expect(ElementDescription.get("a")!.isImpliedEndTag()).toBeFalsy();
    expect(ElementDescription.get("p")!.isImpliedEndTag()).toBeTruthy();
  });

  it("save end tag?", () => {
    expect(ElementDescription.get("a")!.isSaveEndTag()).toBeFalsy();
    expect(ElementDescription.get("br")!.isSaveEndTag()).toBeTruthy();
  });

  it("empty?", () => {
    expect(ElementDescription.get("br")!).toBeEmpty();
    expect(ElementDescription.get("a")!).not.toBeEmpty();
  });

  it("deprecated?", () => {
    expect(ElementDescription.get("applet")!.isDeprecated()).toBeTruthy();
    expect(ElementDescription.get("br")!.isDeprecated()).toBeFalsy();
  });

  it("inline?", () => {
    expect(ElementDescription.get("strong")!.isInline()).toBeTruthy();
    expect(ElementDescription.get("div")!.isInline()).toBeFalsy();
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
    if (usesLibxml(">= 2.14.0")) {
      expect(subElements.length).toBe(0);
    } else if (usesLibxml()) {
      expect(subElements.length).toBe(65);
    } else {
      expect(subElements.length).toBe(105);
    }
  });

  it("default sub element", () => {
    const subElement = ElementDescription.get("body")!.defaultSubElement;
    if (usesLibxml(">= 2.14.0")) {
      expect(subElement).toBeNull();
    } else {
      expect(subElement).toBe("div");
    }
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
    if (usesLibxml(">= 2.14.0")) {
      expect(attrs.length).toBe(0);
    } else {
      expect(attrs.length).toBe(2);
    }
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
