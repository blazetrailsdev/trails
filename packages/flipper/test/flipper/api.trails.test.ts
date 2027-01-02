import { MockRequest, Request, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { beforeEach, describe, expect, it } from "vitest";
import { Api } from "../../lib/api.js";
import { Action } from "../../lib/api/action.js";
import type { DSL } from "../../lib/dsl.js";
import "../spec-helper.js";
import {
  apiErrorCodeReferenceUrl,
  apiNotFoundResponse,
  buildApi,
  buildFlipper,
  callApp,
  callWithoutRackInput,
} from "../support/spec-helpers.js";

class FeatureAction extends Action {
  static {
    this.route(/^\/features\/(?<feature_name>.*)\/?$/);
  }

  declare _featureName?: string | null;
  featureName = Action.FeatureNameFromRoute.featureName;

  async get(): Promise<RackResponse> {
    const name = this.featureName()!;
    if (!(await this.isFeatureExists(name))) this.jsonErrorResponse("featureNotFound");
    return this.jsonResponse({ name });
  }

  async post(): Promise<RackResponse> {
    await this.flipper.enable(this.featureName()!);
    return this.jsonResponse({ name: this.stringParam("name") }, 201);
  }
}

const REQUEST_INVALID = {
  code: 8,
  message: "Request invalid.",
  more_info: apiErrorCodeReferenceUrl(),
};
const FORM = "application/x-www-form-urlencoded";

const envFor = (path: string, method: string, type: string, input: string | Uint8Array) =>
  MockRequest.envFor(path, { ":method": method, ":input": input, CONTENT_TYPE: type });

const multipart = (...names: string[]) =>
  [
    ...names.map((name) => `--AaB\r\ncontent-disposition: form-data; name="${name}"\r\n\r\n1\r\n`),
    "--AaB--\r\n",
  ].join("");

describe("Flipper::Api", () => {
  let flipper: DSL;
  let app: ReturnType<typeof buildApi>;

  const answer = async (env: RackEnv) => {
    const [status, , body] = await callApp(app, env);
    return [status, JSON.parse(body)];
  };
  const run = (env: RackEnv) =>
    callApp((e: RackEnv) => FeatureAction.run(flipper, new Request(e)), env);

  beforeEach(() => {
    flipper = buildFlipper();
    app = buildApi(flipper);
  });

  it("answers 404 with an empty object when no action matches", async () => {
    expect(await answer(MockRequest.envFor("/nope"))).toEqual([404, {}]);
    expect((await callWithoutRackInput(app, "/nope"))[0]).toBe(404);
    expect(rbInspect(app)).toBe("Flipper::Api");
  });

  describe("json params", () => {
    const json = (path: string, body: string | Uint8Array, env: RackEnv = {}) => ({
      ...envFor(path, "POST", "application/json", body),
      ...env,
    });

    it("merges a json body into the query string", async () => {
      const env = json("/x?a=1", '{"name":"search"}');
      expect(await answer(env)).toEqual([404, {}]);
      expect(env.QUERY_STRING).toBe("a=1&name=search");
      expect(env.parsed_request_body).toEqual({ name: "search" });
    });

    it.for<[string, () => RackEnv]>([
      ["a body over 1 MiB", () => json("/x", `{"a":"${"x".repeat(1024 * 1024)}"}`)],
      ["a gzip content encoding", () => json("/x", "{}", { HTTP_CONTENT_ENCODING: "gzip" })],
      [
        "a content type Ruby strips and an encoding it does not",
        () =>
          json("/x", "{}", {
            CONTENT_TYPE: " application/json ;a",
            HTTP_CONTENT_ENCODING: "identity\u00a0",
          }),
      ],
      ["malformed json", () => json("/x", "{")],
      ["a json array", () => json("/x", "[]")],
      ["a hash in the query and a string in the body", () => json("/x?a[b]=1", '{"a":"1"}')],
      ["conflicting query shapes", () => json("/x?a=1&a[b]=1", "{}")],
      ["conflicting query shapes in reverse order", () => json("/x?a[]=1&a=1", "{}")],
      ["invalid UTF-8 in the query", () => json("/x?a=%FF", "{}")],
      ["invalid UTF-8 in the body", () => json("/x", Uint8Array.of(123, 34, 255, 34, 58, 49, 125))],
    ])("rejects %s", async ([, env]) => {
      expect(await answer(env())).toEqual([400, REQUEST_INVALID]);
    });

    it("accepts a body of exactly 1 MiB, and leaves an import body alone", async () => {
      expect(await answer(json("/x", `{"a":"${"x".repeat(1024 * 1024 - 8)}"}`))).toEqual([404, {}]);
      expect(await answer(json("/import", "{"))).toEqual([404, {}]);
    });
  });

  describe("an action", () => {
    it("answers its request method, and GET for HEAD", async () => {
      expect(await run(MockRequest.envFor("/features/search"))).toEqual([
        404,
        { "content-type": Api.CONTENT_TYPE },
        JSON.stringify(apiNotFoundResponse()),
      ]);
      expect(await run(envFor("/features/search", "POST", FORM, "name=a"))).toEqual([
        201,
        { "content-type": Api.CONTENT_TYPE },
        '{"name":"a"}',
      ]);
      expect(await flipper.isEnabled("search")).toBe(true);
      expect((await run(envFor("/features/search", "HEAD", "", "")))[0]).toBe(200);
    });

    it("answers 405 with the methods it allows", async () => {
      for (const method of ["DELETE", "PATCH"]) {
        const [status, headers] = await run(envFor("/features/search", method, "", ""));
        expect(status).toBe(405);
        expect((headers as Record<string, string>).allow).toBe("HEAD, GET, POST");
      }
    });

    it("rejects a reserved feature name", async () => {
      const [status, , body] = await run(envFor("/features/__flipper_x", "POST", FORM, ""));
      expect([status, JSON.parse(body).code]).toEqual([422, 9]);
    });

    it.for<[string, () => RackEnv]>([
      ["a feature name that is not UTF-8", () => MockRequest.envFor("/features/%FF")],
      [
        "a feature name with a bad escape",
        () => ({ ...MockRequest.envFor("/"), PATH_INFO: "/features/%zz" }),
      ],
      ["conflicting form shapes", () => envFor("/features/a", "POST", FORM, "a[b]=1&a=1")],
      ["query and form shapes that differ", () => envFor("/features/a?a=1", "POST", FORM, "a[]=1")],
      ["invalid UTF-8 in a form", () => envFor("/features/a", "POST", FORM, "a=%FF")],
      [
        "conflicting multipart shapes",
        () =>
          envFor(
            "/features/a",
            "POST",
            "multipart/form-data; boundary=AaB",
            multipart("a[b]", "a"),
          ),
      ],
    ])("rejects %s", async ([, env]) => {
      const [status, , body] = await run(env());
      expect([status, JSON.parse(body)]).toEqual([400, REQUEST_INVALID]);
    });

    it("reads a well-formed multipart body after it is checked", async () => {
      const env = envFor(
        "/features/a",
        "POST",
        "multipart/form-data; boundary=AaB",
        multipart("name", "b[c]"),
      );
      expect((await run(env))[2]).toBe('{"name":"1"}');
    });
  });
});
