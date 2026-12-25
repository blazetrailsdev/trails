import { MockRequest, type RackEnv } from "@blazetrails/rack";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { describe, expect, it } from "vitest";
import { LazyConditionalGet } from "../lib/contrib/lazy-conditional-get.js";

describe("Rack::LazyConditionalGet", () => {
  it("awaits a cache whose get and set return promises", async () => {
    const store = new Map<string, string>();
    const cache = {
      get: async (key: string) => store.get(key),
      set: async (key: string, value: string) => void store.set(key, value),
    };
    let calls = 0;
    const app = new LazyConditionalGet(async () => {
      calls += 1;
      return [200, { "rack-lazy-conditional-get": "yes" }, ["data"]];
    }, cache);
    const env = (headers: Record<string, string> = {}): RackEnv => MockRequest.envFor("/", headers);

    const [status, headers] = await app.call(env());
    const lastModified = hashAref(headers, "last-modified") as string;
    expect(status).toBe(200);
    expect(lastModified).toBe(store.get(LazyConditionalGet.KEY));

    const [again] = await app.call(env({ HTTP_IF_MODIFIED_SINCE: lastModified }));
    expect(again).toBe(304);
    expect(calls).toBe(1);
  });

  it("answers 304 when neither the cache nor the request has a date", async () => {
    const cache = { get: () => null, set: () => null };
    const app = new LazyConditionalGet(async () => [200, {}, ["data"]], cache);
    expect((await app.call(MockRequest.envFor("/")))[0]).toBe(304);
  });
});
