import { afterEach, describe, expect, it, vi } from "vitest";
import { stubRequest, useTestCase } from "../../test-helper.ts";
import { Metadata } from "../../../app/models/opengraph/metadata.ts";

describe("Opengraph::MetadataTest", () => {
  useTestCase();
  afterEach(() => vi.restoreAllMocks());

  it("successful fetch", async () => {
    const body = `<html>
  <head>
    <meta property="og:url" content="https://example.com">
    <meta property="og:title" content="Hey!">
    <meta property="og:description" content="Hello">
    <meta property="og:image" content="https://example.com/image.png">
  </head>
</html>
`;

    stubRequest("get", "https://www.example.com/", {
      status: 200,
      body: body,
      headers: { "content-type": "text/html" },
    });
    stubRequest("head", "https://example.com/image.png", {
      status: 200,
      headers: { "content-type": "image/png" },
    });

    const metadata = await Metadata.fromUrl("https://www.example.com");
    expect(await metadata.isValid()).toBeTruthy();

    expect(metadata.url).toBe("https://example.com");
    expect(metadata.title).toBe("Hey!");
    expect(metadata.description).toBe("Hello");
    expect(metadata.image).toBe("https://example.com/image.png");
  });

  it("missing opengraph meta tags", async () => {
    stubRequest("get", "https://www.example.com/", {
      status: 200,
      body: "<html><head></head></html>",
      headers: { "content-type": "text/html" },
    });
    const opengraph = await Metadata.fromUrl("https://www.example.com");

    expect(await opengraph.isValid()).toBeFalsy();
    expect(opengraph.errors.fullMessages).toEqual([
      "Title can't be blank",
      "Description can't be blank",
    ]);
  });

  it("URL uses the provided value if the returned value is missing", async () => {
    const body = `<html>
  <head>
    <meta property="og:title" content="Hey!">
    <meta property="og:description" content="Hello">
    <meta property="og:image" content="https://example.com/image.png">
  </head>
</html>
`;

    stubRequest("get", "https://www.example.com/", {
      status: 200,
      body: body,
      headers: { "content-type": "text/html" },
    });
    stubRequest("head", "https://example.com/image.png", {
      status: 200,
      headers: { "content-type": "image/png" },
    });

    const metadata = await Metadata.fromUrl("https://www.example.com");

    expect(await metadata.isValid()).toBeTruthy();
    expect(metadata.url).toBe("https://www.example.com");
  });

  it("URL uses the provided value if the returned value is invalid", async () => {
    const body = `<html>
  <head>
    <meta property="og:url" content="/foo">
    <meta property="og:title" content="Hey!">
    <meta property="og:description" content="Hello">
    <meta property="og:image" content="https://example.com/image.png">
  </head>
</html>
`;

    stubRequest("get", "https://www.example.com/foo", {
      status: 200,
      body: body,
      headers: { "content-type": "text/html" },
    });
    stubRequest("head", "https://example.com/image.png", {
      status: 200,
      headers: { "content-type": "image/png" },
    });

    const metadata = await Metadata.fromUrl("https://www.example.com/foo");

    expect(await metadata.isValid()).toBeTruthy();
    expect(metadata.url).toBe("https://www.example.com/foo");
  });

  it("missing response body", async () => {
    stubRequest("get", "https://www.example.com/", {
      status: 403,
      body: "",
      headers: { "content-type": "text/html" },
    });
    expect(await (await Metadata.fromUrl("https://www.example.com")).isValid()).toBeFalsy();
  });

  it("non html response", async () => {
    stubRequest("get", "https://www.example.com/image", {
      status: 200,
      body: "[blob]",
      headers: { "content-type": "image/jpeg" },
    });
    expect(await (await Metadata.fromUrl("https://www.example.com/image")).isValid()).toBeFalsy();
  });

  it("relative and invalid image URLs are ignored", async () => {
    const body = `<html>
  <head>
    <meta property="og:url" content="https://example.com">
    <meta property="og:title" content="Hey!">
    <meta property="og:description" content="Hello">
    <meta property="og:image" content="%s">
  </head>
</html>
`;

    for (const invalidImageUrl of ["/image.png", "foo", "https/incorrect", "~/etc/password"]) {
      stubRequest("get", "https://www.example.com/", {
        status: 200,
        body: body.replace("%s", invalidImageUrl),
        headers: { "content-type": "text/html" },
      });
      const opengraph = await Metadata.fromUrl("https://www.example.com");

      expect(await opengraph.isValid()).toBeTruthy();
      expect(opengraph.image).toBeNull();
    }
  });

  it("sanitize title and description", async () => {
    const body = `<html>
  <head>
    <meta property="og:title" content="Hey!<script>alert('hi')</script>">
    <meta property="og:description" content="Hello<script>alert('hi')</script>">
    <meta property="og:image" content="https://example.com/image.png">
  </head>
</html>
`;

    stubRequest("get", "https://www.example.com/", {
      status: 200,
      body: body,
      headers: { "content-type": "text/html" },
    });
    stubRequest("head", "https://example.com/image.png", {
      status: 200,
      headers: { "content-type": "image/png" },
    });

    const metadata = await Metadata.fromUrl("https://www.example.com");

    expect(await metadata.isValid()).toBeTruthy();
    expect(metadata.title).toBe("Hey!alert('hi')");
    expect(metadata.description).toBe("Helloalert('hi')");
  });

  it("remove encoded tags from title and description", async () => {
    const body = `<html>
  <head>
    <meta property="og:title" content="Hey!&#x3c;&#x2f;&#x73;&#x63;&#x72;&#x69;&#x70;&#x74;&#x3e;&#x3c;&#x69;&#x6d;&#x67;&#x20;&#x73;&#x72;&#x63;&#x3d;&#x61;&#x20;&#x6f;&#x6e;&#x65;&#x72;&#x72;&#x6f;&#x72;&#x3d;&#x70;&#x72;&#x6f;&#x6d;&#x70;&#x74;&#x28;&#x31;&#x29;&#x3e;">
    <meta property="og:description" content="Hello&#x3c;&#x2f;&#x73;&#x63;&#x72;&#x69;&#x70;&#x74;&#x3e;&#x3c;&#x69;&#x6d;&#x67;&#x20;&#x73;&#x72;&#x63;&#x3d;&#x61;&#x20;&#x6f;&#x6e;&#x65;&#x72;&#x72;&#x6f;&#x72;&#x3d;&#x70;&#x72;&#x6f;&#x6d;&#x70;&#x74;&#x28;&#x32;&#x29;&#x3e;</script>">
    <meta property="og:image" content="https://example.com/image.png">
  </head>
</html>
`;

    stubRequest("get", "https://www.example.com/", {
      status: 200,
      body: body,
      headers: { "content-type": "text/html" },
    });
    stubRequest("head", "https://example.com/image.png", {
      status: 200,
      headers: { "content-type": "image/png" },
    });

    const metadata = await Metadata.fromUrl("https://www.example.com");

    expect(await metadata.isValid()).toBeTruthy();
    expect(metadata.title).toBe("Hey!");
    expect(metadata.description).toBe("Hello");
  });

  it("a title or description that is entirely a markup tag is stripped to blank and rejected", async () => {
    const body = `<html>
  <head>
    <meta property="og:title" content="<img src='x' onerror='alert(document.domain)'/>">
    <meta property="og:description" content="<img src='x' onerror='alert(document.domain)'/>">
    <meta property="og:image" content="https://example.com/image.png">
  </head>
</html>
`;

    stubRequest("get", "https://www.example.com/", {
      status: 200,
      body: body,
      headers: { "content-type": "text/html" },
    });
    stubRequest("head", "https://example.com/image.png", {
      status: 200,
      headers: { "content-type": "image/png" },
    });

    const metadata = await Metadata.fromUrl("https://www.example.com");

    expect(await metadata.isValid()).toBeFalsy();
    expect(metadata.title).toBe("");
    expect(metadata.description).toBe("");
    expect(metadata.errors.fullMessages).toContain("Title can't be blank");
    expect(metadata.errors.fullMessages).toContain("Description can't be blank");
  });

  it("does not allow SVG content type for preview image", async () => {
    const body = `<html>
  <head>
    <meta property="og:url" content="https://example.com">
    <meta property="og:title" content="Hey!">
    <meta property="og:description" content="Hello">
    <meta property="og:image" content="https://example.com/image.svg">
  </head>
</html>
`;

    stubRequest("get", "https://www.example.com/", {
      status: 200,
      body: body,
      headers: { "content-type": "text/html" },
    });
    stubRequest("head", "https://example.com/image.svg", {
      status: 200,
      headers: { "content-type": "image/svg+xml" },
    });

    const metadata = await Metadata.fromUrl("https://www.example.com");
    expect(await metadata.isValid()).toBeTruthy();

    expect(metadata.image).toBeNull();
  });
});
