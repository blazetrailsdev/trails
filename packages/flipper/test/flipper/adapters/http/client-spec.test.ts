import { KeyError } from "@blazetrails/ruby-compat/key-error";
import { HTTP } from "@blazetrails/ruby-compat/net/http";
import { Net } from "@blazetrails/ruby-compat/net/protocol";
import { kernelURI } from "@blazetrails/ruby-compat/uri/common";
import type { HTTP as URIHTTP } from "@blazetrails/ruby-compat/uri";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Client } from "../../../../lib/adapters/http/client.js";
import { Flipper } from "../../../../lib/flipper.js";

function stubRequest(): string[] {
  const requests: string[] = [];
  vi.spyOn(HTTP.prototype, "request").mockImplementation(async function (
    this: InstanceType<typeof HTTP>,
    req,
  ) {
    const port = this.port === 80 ? "" : `:${this.port}`;
    requests.push(`${req.method} http://${this.address}${port}${req.path}`);
    return new Net.HTTPOK("1.1", "200", "OK");
  });
  return requests;
}

describe("Flipper::Adapters::Http::Client", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("#initialize", () => {
    it("requires url", () => {
      const build = () => new Client();
      expect(build).toThrow(KeyError);
      expect(build).toThrow(/^key not found: :url$/);
    });

    it("sets default headers", () => {
      const client = new Client({ url: "http://example.com" });
      expect(client.headers).toEqual({
        "content-type": "application/json",
        accept: "application/json",
        "user-agent": `Flipper HTTP Adapter v${Flipper.VERSION}`,
      });
    });

    it("adds custom headers", () => {
      const client = new Client({
        url: "http://example.com",
        headers: { "custom-header": "value" },
      });
      expect(client.headers).toMatchObject({ "custom-header": "value" });
    });

    it("overrides default headers with custom headers", () => {
      const client = new Client({
        url: "http://example.com",
        headers: { "content-type": "text/plain" },
      });
      expect(client.headers["content-type"]).toEqual("text/plain");
    });
  });

  it("leaves a URI passed as the url untouched", () => {
    const url = Object.freeze(kernelURI("http://example.com/flipper/api/")) as URIHTTP;
    const client = new Client({ url });
    expect(client.uri.path).toEqual("/flipper/api");
    expect(url.path).toEqual("/flipper/api/");
  });

  describe("#add_header", () => {
    it("can add string header", () => {
      const client = new Client({ url: "http://example.com" });
      client.addHeader("key", "value");
      expect(client.headers["key"]).toEqual("value");
    });

    it("standardizes key to lowercase", () => {
      const client = new Client({ url: "http://example.com" });
      client.addHeader("Content-Type", "value");
      expect(client.headers["content-type"]).toEqual("value");
    });

    it("standardizes key to dashes", () => {
      const client = new Client({ url: "http://example.com" });
      client.addHeader("content_type", "value");
      expect(client.headers["content-type"]).toEqual("value");
    });

    it("can add symbol header", () => {
      const client = new Client({ url: "http://example.com" });
      client.addHeader("key", "value");
      expect(client.headers["key"]).toEqual("value");
    });

    it("overrides existing header", () => {
      const client = new Client({ url: "http://example.com" });
      client.addHeader("key", "value 1");
      client.addHeader("key", "value 2");
      expect(client.headers["key"]).toEqual("value 2");
    });
  });

  describe("#get", () => {
    for (const [url, path, expected] of [
      ["http://example.com/flipper/api", "/features", "http://example.com/flipper/api/features"],
      ["http://example.com/flipper/api/", "/features", "http://example.com/flipper/api/features"],
      ["http://example.com/", "/features", "http://example.com/features"],
      [
        "http://example.com/flipper/api?token=abc",
        "/features?keys=a",
        "http://example.com/flipper/api/features?token=abc&keys=a",
      ],
    ]) {
      it(`requests ${expected} for ${path} under ${url}`, async () => {
        const requests = stubRequest();
        await new Client({ url }).get(path);
        expect(requests).toEqual([`GET ${expected}`]);
      });
    }
  });
});
