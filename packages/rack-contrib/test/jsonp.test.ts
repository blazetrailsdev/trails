/* eslint-disable vitest/no-conditional-in-test, vitest/no-conditional-expect -- mirrors the "\u2028" == 'u2028' arms of spec_rack_jsonp.rb */
import { Lint, MockRequest, type RackApp, type RackResponse } from "@blazetrails/rack";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { describe, expect, it } from "vitest";
import { JSONP } from "../lib/contrib/jsonp.js";
import { toA } from "./support/to-a.js";

describe("Rack::JSONP", () => {
  function jsonp(app: RackApp): Lint {
    return new Lint(new JSONP(app));
  }

  async function normalizeResponse(response: RackResponse): Promise<RackResponse> {
    response[2] = await toA(response[2]);
    return response;
  }

  describe("when a callback parameter is provided", () => {
    it("should wrap the response body in the Javascript callback if JSON", async () => {
      const testBody = '{"bar":"foo"}';
      const callback = "foo";
      const app: RackApp = async (_env) => [
        200,
        { "content-type": "application/json" },
        [testBody],
      ];
      const request = MockRequest.envFor("/", { ":params": `foo=bar&callback=${callback}` });
      const body = (await jsonp(app).call(request))[2];
      expect(await toA(body)).toEqual([`/**/${callback}(${testBody})`]);
    });

    it("should not wrap the response body in a callback if body is not JSON", async () => {
      const testBody = '{"bar":"foo"}';
      const callback = "foo";
      const app: RackApp = async (_env) => [200, { "content-type": "text/plain" }, [testBody]];
      const request = MockRequest.envFor("/", { ":params": `foo=bar&callback=${callback}` });
      const body = (await jsonp(app).call(request))[2];
      expect(await toA(body)).toEqual(['{"bar":"foo"}']);
    });

    it("should update content length if it was set", async () => {
      const testBody = '{"bar":"foo"}';
      const callback = "foo";
      const app: RackApp = async (_env) => [
        200,
        { "content-type": "application/json", "Content-Length": testBody.length as never },
        [testBody],
      ];
      const request = MockRequest.envFor("/", { ":params": `foo=bar&callback=${callback}` });

      const headers = (await jsonp(app).call(request))[1];
      const expectedLength = "/**/".length + testBody.length + callback.length + "()".length;
      expect(hashAref(headers, "Content-Length")).toBe(String(expectedLength));
    });

    it("should not touch content length if not set", async () => {
      const testBody = '{"bar":"foo"}';
      const callback = "foo";
      const app: RackApp = async (_env) => [
        200,
        { "content-type": "application/json" },
        [testBody],
      ];
      const request = MockRequest.envFor("/", { ":params": `foo=bar&callback=${callback}` });
      const headers = (await jsonp(app).call(request))[1];
      expect(hashAref(headers, "Content-Length")).toBeNull();
    });

    it("should modify the content type to application/javascript", async () => {
      const testBody = '{"bar":"foo"}';
      const callback = "foo";
      const app: RackApp = async (_env) => [
        200,
        { "content-type": "application/json" },
        [testBody],
      ];
      const request = MockRequest.envFor("/", { ":params": `foo=bar&callback=${callback}` });
      const headers = (await jsonp(app).call(request))[1];
      expect(hashAref(headers, "content-type")).toBe("application/javascript");
    });

    it("should not allow literal U+2028 or U+2029", async () => {
      const testBody = '{"bar":"\u2028 and \u2029"}';
      const callback = "foo";
      const app: RackApp = async (_env) => [
        200,
        { "content-type": "application/json" },
        [testBody],
      ];
      const request = MockRequest.envFor("/", { ":params": `foo=bar&callback=${callback}` });
      const body = (await jsonp(app).call(request))[2];
      const escape: string = "\u2028";
      if (escape !== "u2028") {
        expect((await toA(body)).join("")).not.toMatch(/\u2028|\u2029/);
      } else {
        expect((await toA(body)).join("")).not.toMatch(/\xe2\x80\xa8|\xe2\x80\xa9/);
      }
    });

    describe("but is empty", () => {
      it("with assignment", async () => {
        const testBody = '{"bar":"foo"}';
        const callback = "";
        const app: RackApp = async (_env) => [
          200,
          { "content-type": "application/json" },
          [testBody],
        ];
        const request = MockRequest.envFor("/", { ":params": `foo=bar&callback=${callback}` });
        const body = (await jsonp(app).call(request))[2];
        expect(await toA(body)).toEqual(['{"bar":"foo"}']);
      });

      it("without assignment", async () => {
        const testBody = '{"bar":"foo"}';
        const app: RackApp = async (_env) => [
          200,
          { "content-type": "application/json" },
          [testBody],
        ];
        const request = MockRequest.envFor("/", { ":params": "foo=bar&callback" });
        const body = (await jsonp(app).call(request))[2];
        expect(await toA(body)).toEqual(['{"bar":"foo"}']);
      });
    });

    describe("but is invalid", () => {
      describe("with content-type application/json", () => {
        it('should return "Bad Request"', async () => {
          const testBody = '{"bar":"foo"}';
          const callback = "*";
          const contentType = "application/json";
          const app: RackApp = async (_env) => [200, { "content-type": contentType }, [testBody]];
          const request = MockRequest.envFor("/", { ":params": `foo=bar&callback=${callback}` });
          const body = (await jsonp(app).call(request))[2];
          expect(await toA(body)).toEqual(["Bad Request"]);
        });

        it("should return set the response code to 400", async () => {
          const testBody = '{"bar":"foo"}';
          const callback = "*";
          const contentType = "application/json";
          const app: RackApp = async (_env) => [200, { "content-type": contentType }, [testBody]];
          const request = MockRequest.envFor("/", { ":params": `foo=bar&callback=${callback}` });
          const responseCode = (await jsonp(app).call(request))[0];
          expect(responseCode).toBe(400);
        });
      });

      describe("with content-type text/plain", () => {
        it('should return "Good Request"', async () => {
          const testBody = "Good Request";
          const callback = "*";
          const contentType = "text/plain";
          const app: RackApp = async (_env) => [200, { "content-type": contentType }, [testBody]];
          const request = MockRequest.envFor("/", { ":params": `foo=bar&callback=${callback}` });
          const body = (await jsonp(app).call(request))[2];
          expect(await toA(body)).toEqual(["Good Request"]);
        });

        it("should not change the response code from 200", async () => {
          const testBody = '{"bar":"foo"}';
          const callback = "*";
          const contentType = "text/plain";
          const app: RackApp = async (_env) => [200, { "content-type": contentType }, [testBody]];
          const request = MockRequest.envFor("/", { ":params": `foo=bar&callback=${callback}` });
          const responseCode = (await jsonp(app).call(request))[0];
          expect(responseCode).toBe(200);
        });
      });
    });

    describe("with XSS vulnerability attempts", () => {
      function request(callback: string, body = '{"bar":"foo"}'): Promise<RackResponse> {
        const app: RackApp = async (_env) => [200, { "content-type": "application/json" }, [body]];
        const request = MockRequest.envFor("/", { ":params": `foo=bar&callback=${callback}` });
        return jsonp(app).call(request);
      }

      async function assertBadRequest(response: RackResponse): Promise<void> {
        expect(response).not.toBeUndefined();
        const [status, , body] = response;
        expect(status).toBe(400);
        expect(await toA(body)).toEqual(["Bad Request"]);
      }

      it("should return bad request for callback with invalid characters", async () => {
        await assertBadRequest(await request("foo<bar>baz()$"));
      });

      it("should return bad request for callbacks with <script> tags", async () => {
        await assertBadRequest(await request("foo<script>alert(1)</script>"));
      });

      it("should return bad requests for callbacks with multiple statements", async () => {
        await assertBadRequest(await request("foo%3balert(1)//"));
      });

      it("should not return a bad request for callbacks with dots in the callback", async () => {
        const callback = "foo.bar.baz";
        const testBody = '{"foo":"bar"}';
        const [status, , body] = await request(callback, testBody);
        expect(status).toBe(200);
        expect(await toA(body)).toEqual([`/**/${callback}(${testBody})`]);
      });
    });
  });

  it("should not change anything if no callback param is provided", async () => {
    const testBody = ['{"bar":"foo"}'];
    const app: RackApp = async (_env) => [200, { "content-type": "application/json" }, testBody];
    const request = MockRequest.envFor("/", { ":params": "foo=bar" });
    const body = (await jsonp(app).call(request))[2];
    expect(await toA(body)).toEqual(testBody);
  });

  it("should not change anything if it's not a json response", async () => {
    const testBody = "<html><body>404 Not Found</body></html>";
    const app: RackApp = async (_env) => [404, { "content-type": "text/html" }, [testBody]];
    const request = MockRequest.envFor("/", {
      ":params": "callback=foo",
      HTTP_ACCEPT: "application/json",
    });
    const body = (await jsonp(app).call(request))[2];
    expect(await toA(body)).toEqual([testBody]);
  });

  it("should not change anything if there is no content-type header", async () => {
    const testBody = "<html><body>404 Not Found</body></html>";
    const app: RackApp = async (_env) => [404, {}, [testBody]];
    const request = MockRequest.envFor("/", {
      ":params": "callback=foo",
      HTTP_ACCEPT: "application/json",
    });
    const body = (await jsonp(app).call(request))[2];
    expect(await toA(body)).toEqual([testBody]);
  });

  it("should not change anything if the request doesn't have a body", async () => {
    const app1: RackApp = async (_env) => [100, {}, []];
    const app2: RackApp = async (_env) => [204, {}, []];
    const app3: RackApp = async (_env) => [304, {}, []];
    const request = MockRequest.envFor("/", {
      ":params": "callback=foo",
      HTTP_ACCEPT: "application/json",
    });
    expect(await normalizeResponse(await jsonp(app1).call(request))).toEqual(
      await app1(MockRequest.envFor("/")),
    );
    expect(await normalizeResponse(await jsonp(app2).call(request))).toEqual(
      await app2(MockRequest.envFor("/")),
    );
    expect(await normalizeResponse(await jsonp(app3).call(request))).toEqual(
      await app3(MockRequest.envFor("/")),
    );
  });
});
