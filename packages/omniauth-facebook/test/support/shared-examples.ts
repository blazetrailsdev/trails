import { expect, it } from "vitest";
import type { StrategyTestCase } from "../helper.js";

type Params = Record<string, unknown>;

export function oAuth2StrategyTests(test: () => StrategyTestCase): void {
  it("should be initialized with symbolized client_options", () => {
    test().options = { clientOptions: { authorizeUrl: "https://example.com" } };
    expect(test().strategy().client().options.authorizeUrl).toEqual("https://example.com");
  });

  it("should include any authorize params passed in the :authorize_params option", async () => {
    test().options = { authorizeParams: { foo: "bar", baz: "zip" } };
    expect((await test().strategy().authorizeParams()).get("foo")).toEqual("bar");
    expect((await test().strategy().authorizeParams()).get("baz")).toEqual("zip");
  });

  it("should include top-level options that are marked as :authorize_options", async () => {
    test().options = { authorizeOptions: ["scope", "foo"], scope: "bar", foo: "baz" };
    expect((await test().strategy().authorizeParams()).get("scope")).toEqual("bar");
    expect((await test().strategy().authorizeParams()).get("foo")).toEqual("baz");
  });

  it("should exclude top-level options that are not passed", async () => {
    test().options = { authorizeOptions: ["bar"] };
    expect((await test().strategy().authorizeParams()).toHash()).not.toHaveProperty(":bar");
    expect((await test().strategy().authorizeParams()).toHash()).not.toHaveProperty("bar");
  });

  it("should store random state in the session when none is present in authorize or request params", async () => {
    expect([...(await test().strategy().authorizeParams()).keys()]).toContainEqual("state");
    expect((await test().strategy().authorizeParams()).get("state")).not.toHaveLength(0);
    expect((test().strategy().session() as Params)["omniauth.state"]).not.toHaveLength(0);
    const state = (await test().strategy().authorizeParams()).get("state");
    expect((test().strategy().session() as Params)["omniauth.state"]).toEqual(state);
  });

  it("should not store state in the session when present in authorize params vs. a random one", async () => {
    test().options = { authorizeParams: { state: "bar" } };
    expect((await test().strategy().authorizeParams()).get("state")).not.toHaveLength(0);
    expect((await test().strategy().authorizeParams()).get("state")).not.toEqual("bar");
    expect((test().strategy().session() as Params)["omniauth.state"]).not.toHaveLength(0);
    expect((test().strategy().session() as Params)["omniauth.state"]).not.toEqual("bar");
  });

  it("should not store state in the session when present in request params vs. a random one", async () => {
    test().request.params = { state: "foo" };
    expect((await test().strategy().authorizeParams()).get("state")).not.toHaveLength(0);
    expect((await test().strategy().authorizeParams()).get("state")).not.toEqual("foo");
    expect((test().strategy().session() as Params)["omniauth.state"]).not.toHaveLength(0);
    expect((test().strategy().session() as Params)["omniauth.state"]).not.toEqual("foo");
  });

  it("should include any authorize params passed in the :token_params option", async () => {
    test().options = { tokenParams: { foo: "bar", baz: "zip" } };
    expect((await test().strategy().tokenParams()).get("foo")).toEqual("bar");
    expect((await test().strategy().tokenParams()).get("baz")).toEqual("zip");
  });

  it("should include top-level options that are marked as :token_options", async () => {
    test().options = { tokenOptions: ["scope", "foo"], scope: "bar", foo: "baz" };
    expect((await test().strategy().tokenParams()).get("scope")).toEqual("bar");
    expect((await test().strategy().tokenParams()).get("foo")).toEqual("baz");
  });
}
