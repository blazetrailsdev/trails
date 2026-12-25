import { MockRequest } from "@blazetrails/rack";
import { describe, expect, it } from "vitest";
import { ResponseCache } from "../lib/contrib/response-cache.js";

class DownCache {
  async set(_key: string, _value: unknown): Promise<void> {
    throw new Error("cache is down");
  }
}

describe("Rack::ResponseCache", () => {
  it("raises the error of a cache whose set rejects", async () => {
    const app = new ResponseCache(
      async () => [200, { "Content-Type": "text/html" }, ["<h1>hi</h1>"]],
      new DownCache(),
    );
    await expect(app.call(MockRequest.envFor("/path"))).rejects.toThrow("cache is down");
  });
});
