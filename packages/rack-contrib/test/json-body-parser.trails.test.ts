import { MockRequest } from "@blazetrails/rack";
import { describe, expect, it } from "vitest";
import { JSONBodyParser } from "../lib/contrib/json-body-parser.js";

describe("Rack::JSONBodyParser", () => {
  it("answers 400 when a parser raises a native error", async () => {
    const app = new JSONBodyParser(
      async () => [200, {}, []],
      (body) => JSON.parse(body as string),
    );
    const env = MockRequest.envFor("/", {
      ":method": "POST",
      ":input": "{bad",
      CONTENT_TYPE: "application/json",
    });
    expect((await app.call(env))[0]).toBe(400);
  });
});
