import { Lint, MockRequest, Request, type RackApp, type RackResponse } from "@blazetrails/rack";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { JSON } from "@blazetrails/ruby-compat/json";
import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { PostBodyContentTypeParser } from "../lib/contrib/post-body-content-type-parser.js";
import { toA } from "./support/to-a.js";

async function paramsForRequest(
  body: string,
  contentType: string,
  block?: (body: string | Uint8Array) => unknown,
): Promise<object> {
  let params: object = {};
  const env = MockRequest.envFor("/", {
    ":method": "POST",
    ":input": body,
    CONTENT_TYPE: contentType,
  });
  const app: RackApp = async (env) => {
    params = new Request(env).POST;
    return [200, { "content-type": "text/plain" }, []];
  };
  await new Lint(new PostBodyContentTypeParser(app, block)).call(env);
  return params;
}

describe("Rack::PostBodyContentTypeParser", () => {
  it("should parse 'application/json' requests", async () => {
    const params = await paramsForRequest('{"key":"value"}', "application/json");
    expect(hashAref(params, "key")).toBe("value");
  });

  it("should parse 'application/json; charset=utf-8' requests", async () => {
    const params = await paramsForRequest('{"key":"value"}', "application/json; charset=utf-8");
    expect(hashAref(params, "key")).toBe("value");
  });

  it("should parse 'application/json' requests with empty body", async () => {
    const params = await paramsForRequest("", "application/json");
    expect(params).toEqualRuby({});
  });

  it("shouldn't affect form-urlencoded requests", async () => {
    const params = await paramsForRequest("key=value", "application/x-www-form-urlencoded");
    expect(hashAref(params, "key")).toBe("value");
  });

  it("should apply given block to body", async () => {
    const params = (await paramsForRequest('{"key":"value"}', "application/json", (body) => ({
      payload: JSON.parse(body),
    }))) as { payload: { key: string } };
    expect(params["payload"]).not.toBeUndefined();
    expect(params["payload"]["key"]).toBe("value");
  });

  describe("contradiction between body and type", () => {
    async function assertFailedToParseAsJson(response: RackResponse): Promise<void> {
      expect(response).not.toBeUndefined();
      const [status, , body] = response;
      expect(status).toBe(400);
      expect(await toA(body)).toEqual(["failed to parse body as JSON"]);
    }

    it("should return bad request with invalid JSON", async () => {
      const testBody = '"bar":"foo"}';
      const env = MockRequest.envFor("/", {
        ":method": "POST",
        ":input": testBody,
        CONTENT_TYPE: "application/json",
      });
      const app: RackApp = async (_env) => [200, { "content-type": "text/plain" }, []];
      const response = await new Lint(new PostBodyContentTypeParser(app)).call(env);

      await assertFailedToParseAsJson(response);
    });
  });
});
