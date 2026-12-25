import { Lint, MockRequest, Request, type RackApp, type RackEnv } from "@blazetrails/rack";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { JSON } from "@blazetrails/ruby-compat/json";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { describe, expect, it } from "vitest";
import { JSONBodyParser } from "../lib/contrib/json-body-parser.js";
import { toA } from "./support/to-a.js";

describe("Rack::JSONBodyParser", () => {
  function app(): RackApp {
    return async (env) => [200, {}, [rbInspect(new Request(env).params)]];
  }

  function mockEnv({
    input = '{"key": "value"}',
    type = "application/json",
  }: { input?: string; type?: string | null } = {}): RackEnv {
    const headers =
      type != null
        ? { ":input": input, REQUEST_METHOD: "POST", CONTENT_TYPE: type }
        : { ":input": input, REQUEST_METHOD: "POST" };

    return MockRequest.envFor("/", headers);
  }

  function createParser(
    app: RackApp,
    ...args: ConstructorParameters<typeof JSONBodyParser> extends [unknown, ...infer R] ? R : never
  ): Lint {
    return new Lint(new JSONBodyParser(app, ...args));
  }

  it("should parse 'application/json' requests", async () => {
    const res = await createParser(app()).call(mockEnv());
    expect((await toA(res[2])).join("")).toBe('{"key"=>"value"}');
  });

  it("should parse 'application/json; charset=utf-8' requests", async () => {
    const env = mockEnv({ type: "application/json; charset=utf-8" });
    const res = await createParser(app()).call(env);
    expect((await toA(res[2])).join("")).toBe('{"key"=>"value"}');
  });

  it("should parse 'application/json' requests with an empty body", async () => {
    const res = await createParser(app()).call(mockEnv({ input: "" }));
    expect((await toA(res[2])).join("")).toBe("{}");
  });

  it("shouldn't affect form-urlencoded requests", async () => {
    const env = mockEnv({ input: "key=value", type: "application/x-www-form-urlencoded" });
    const res = await createParser(app()).call(env);
    expect((await toA(res[2])).join("")).toBe('{"key"=>"value"}');
  });

  it("should not parse non-json media types", async () => {
    const env = mockEnv({ type: "text/plain" });
    const res = await createParser(app()).call(env);
    expect((await toA(res[2])).join("")).toBe("{}");
  });

  it("shouldn't parse or error when CONTENT_TYPE is nil", async () => {
    const env = mockEnv({ type: null });
    const res = await createParser(app()).call(env);
    expect((await toA(res[2])).join("")).toBe('{"{\\"key\\": \\"value\\"}"=>nil}');
  });

  it("should not rescue JSON:ParserError raised by the app", async () => {
    const env = mockEnv();
    const app: RackApp = async (_env) => {
      throw new JSON.ParserError();
    };
    await expect(createParser(app).call(env)).rejects.toThrow(JSON.ParserError);
  });

  it("should rescue StandardError subclasses raised by the parser", async () => {
    class CustomParserError extends StandardError {}

    const parser = createParser(app(), (_body) => {
      throw new CustomParserError();
    });

    const res = await parser.call(mockEnv());
    expect(res[0]).toBe(400);
  });

  describe("contradiction between body and type", () => {
    it("should return bad request with a JSON-encoded error message", async () => {
      const env = mockEnv({ input: "This is not JSON" });
      const [status, headers, body] = await createParser(app()).call(env);
      expect(status).toBe(400);
      expect(hashAref(headers, "content-type")).toBe("application/json");
      for (const part of await toA(body)) {
        expect((JSON.parse(part) as Record<string, unknown>)["error"]).not.toBeUndefined();
      }
    });
  });

  describe("with configuration", () => {
    it("should use a given block to parse the JSON body", async () => {
      const parser = createParser(app(), (body) => ({ payload: JSON.parse(body) }));
      const res = await parser.call(mockEnv());
      expect((await toA(res[2])).join("")).toBe('{"payload"=>{"key"=>"value"}}');
    });

    it("should accept an array of HTTP verbs to parse", async () => {
      const env = { ...mockEnv(), REQUEST_METHOD: "GET" };
      const parser = createParser(app(), { verbs: ["GET"] });

      let res = await parser.call(env);
      expect((await toA(res[2])).join("")).toBe('{"key"=>"value"}');

      res = await parser.call(mockEnv());
      expect((await toA(res[2])).join("")).toBe("{}");
    });

    it("should accept an Array of media-types to parse", async () => {
      const parser = createParser(app(), { media: ["application/json", "text/plain"] });
      const env = mockEnv({ type: "text/plain" });
      let res = await parser.call(env);
      expect((await toA(res[2])).join("")).toBe('{"key"=>"value"}');

      const htmlEnv = mockEnv({ type: "text/html" });
      res = await parser.call(htmlEnv);
      expect((await toA(res[2])).join("")).toBe("{}");
    });

    it("should accept a Regexp as a media-type matcher", async () => {
      const parser = createParser(app(), { media: /json/ });
      const env = mockEnv({ type: "weird/json.odd" });
      const res = await parser.call(env);
      expect((await toA(res[2])).join("")).toBe('{"key"=>"value"}');
    });

    it("should accept a String as a media-type matcher", async () => {
      const parser = createParser(app(), { media: "application/vnd.api+json" });
      const env = mockEnv({ type: "application/vnd.api+json" });
      const res = await parser.call(env);
      expect((await toA(res[2])).join("")).toBe('{"key"=>"value"}');
    });
  });
});
