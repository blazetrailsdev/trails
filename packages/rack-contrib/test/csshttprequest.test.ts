/* eslint-disable vitest/no-conditional-in-test, vitest/no-conditional-expect -- mirrors the `if Rack.release < "3"` arms of the spec */
import { Lint, MockRequest, release, type RackApp, type RackEnv } from "@blazetrails/rack";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { CSSHTTPRequest } from "../lib/contrib/csshttprequest.js";
import { CSSHTTPRequest as Encoder } from "../lib/csshttprequest/csshttprequest.js";
import { toA } from "./support/to-a.js";

describe("Rack::CSSHTTPRequest", () => {
  function cssHttlRequest(app: RackApp): Lint {
    return new Lint(new CSSHTTPRequest(app));
  }

  let testBody: string;
  let testHeaders: Record<string, string>;
  let encodedBody: string;
  let app: RackApp;

  beforeEach(() => {
    testBody = '{"bar":"foo"}';
    testHeaders =
      release() < "3" ? { "Content-Type": "text/plain" } : { "content-type": "text/plain" };
    encodedBody = Encoder.encode(testBody);
    app = async (_env) => [200, testHeaders, [testBody]];
  });

  it("env['csshttprequest.chr'] should be set to true when \
        PATH_INFO ends with '.chr'", async () => {
    const request = MockRequest.envFor("/blah.chr", { ":fatal": true });
    await cssHttlRequest(app).call(request);
    expect(request["csshttprequest.chr"]).toBe(true);
  });

  it("env['csshttprequest.chr'] should be set to true when \
        request parameter _format == 'chr'", async () => {
    const request = MockRequest.envFor("/?_format=chr", { ":fatal": true });
    await cssHttlRequest(app).call(request);
    expect(request["csshttprequest.chr"]).toBe(true);
  });

  it("should not change the headers or response when !env['csshttprequest.chr']", async () => {
    const request = MockRequest.envFor("/", { ":fatal": true });
    const [, headers, body] = await cssHttlRequest(app).call(request);
    expect(headers).toEqualRuby(testHeaders);
    expect((await toA(body)).join("")).toBe(testBody);
  });

  describe("when env['csshttprequest.chr']", () => {
    let request: RackEnv;

    beforeEach(() => {
      request = MockRequest.envFor("/", { "csshttprequest.chr": true, ":fatal": true });
    });

    it("should return encoded body", async () => {
      const body = (await cssHttlRequest(app).call(request))[2];
      expect((await toA(body)).join("")).toBe(encodedBody);
    });

    it("should modify the content length to the correct value", async () => {
      const headers = (await cssHttlRequest(app).call(request))[1];
      expect(hashAref(headers, "Content-Length")).toBe(String(encodedBody.length));
    });

    it("should modify the content type to the correct value", async () => {
      const headers = (await cssHttlRequest(app).call(request))[1];
      expect(hashAref(headers, "Content-Type")).toBe("text/css");
    });

    it("should not modify any other headers", async () => {
      const headers = (await cssHttlRequest(app).call(request))[1];
      if (release() < "3") {
        expect(headers).toEqualRuby({
          ...testHeaders,
          "Content-Type": "text/css",
          "Content-Length": String(encodedBody.length),
        });
      } else {
        expect(headers).toEqualRuby({
          ...testHeaders,
          "content-type": "text/css",
          "content-length": String(encodedBody.length),
        });
      }
    });
  });
});
