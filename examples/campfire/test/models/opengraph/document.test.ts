import { describe, expect, it } from "vitest";
import { useTestCase } from "../../test-helper.ts";
import { Document } from "../../../app/models/opengraph/document.ts";

describe("Opengraph::DocumentTest", () => {
  useTestCase();

  it("extract opengraph tags using property attribute", () => {
    const document = new Document(
      '<html><head><meta property="og:url" content="https://example.com"><meta property="og:title" content="Hey!"><meta property="og:description" content="desc.."><meta property="og:image" content="https://example.com/image.png"></head></html>',
    );
    const attributes = document.opengraphAttributes;

    expect(attributes.url).toBe("https://example.com");
    expect(attributes.title).toBe("Hey!");
    expect(attributes.description).toBe("desc..");
    expect(attributes.image).toBe("https://example.com/image.png");
  });

  it("extract opengraph tags using name attribute", () => {
    const document = new Document(
      '<html><head><meta name="og:url" content="https://example.com"><meta name="og:title" content="Hey!"><meta name="og:description" content="desc.."><meta name="og:image" content="https://example.com/image.png"></head></html>',
    );
    const attributes = document.opengraphAttributes;

    expect(attributes.url).toBe("https://example.com");
    expect(attributes.title).toBe("Hey!");
    expect(attributes.description).toBe("desc..");
    expect(attributes.image).toBe("https://example.com/image.png");
  });

  it("document containing missing meta encoding tag and non-UTF8 characters", () => {
    const document = new Document(
      '<html><head><meta name="og:url" content="https://example.com"><meta name="og:title" content="Hey!"><meta name="og:description" content="Hello â\u0080\u0099World"><meta name="og:image" content="https://example.com/image.png"></head></html>',
    );
    const attributes = document.opengraphAttributes;

    expect(attributes.url).toBe("https://example.com");
    expect(attributes.title).toBe("Hey!");
    expect(attributes.description).toBe("Hello World");
    expect(attributes.image).toBe("https://example.com/image.png");
  });
});
