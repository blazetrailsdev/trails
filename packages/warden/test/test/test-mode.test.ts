import type {} from "@blazetrails/vitest-matchers";
import { beforeAll, beforeEach, afterEach, describe, expect, it } from "vitest";
import { Proxy, Warden } from "../../lib/index.js";
import { loadStrategies } from "../helpers/load-strategies.js";
import { envWithParams, setupRack, validResponse } from "../helpers/request-helper.js";

describe("Warden::Test::WardenHelpers", () => {
  let captures: unknown[];
  let app: (e: Record<string, unknown>) => unknown;

  beforeAll(() => {
    loadStrategies();
    Warden.testModeBang!();
  });

  beforeEach(() => {
    captures = [];
    app = (_e) => validResponse();
  });

  afterEach(() => {
    Warden.testResetBang!();
  });

  it("is expected to respond to #test_mode!", () => {
    expect(Warden).toRespondTo("testModeBang");
  });
  it("is expected to respond to #on_next_request", () => {
    expect(Warden).toRespondTo("onNextRequest");
  });
  it("is expected to respond to #test_reset!", () => {
    expect(Warden).toRespondTo("testResetBang");
  });

  it("should execute the on_next_request block on the next request", async () => {
    Warden.onNextRequest!((warden) => {
      captures.push(warden);
    });

    await setupRack(app).call(envWithParams());
    expect(captures.length).toBe(1);
    expect(captures[0]).toBeInstanceOf(Proxy);
  });

  it("should execute many on_next_request blocks on the next request", async () => {
    Warden.onNextRequest!((_w) => captures.push("first"));
    Warden.onNextRequest!((_w) => captures.push("second"));
    await setupRack(app).call(envWithParams());
    expect(captures).toEqual(["first", "second"]);
  });

  it("should not execute on_next_request blocks on subsequent requests", async () => {
    const rack = setupRack(app);
    Warden.onNextRequest!((_w) => captures.push("first"));
    await rack.call(envWithParams());
    expect(captures).toEqual(["first"]);
    captures.length = 0;
    await rack.call(envWithParams());
    expect(captures).toBeEmpty();
  });

  it("should allow me to set new_on_next_request items to execute in the same test", async () => {
    const rack = setupRack(app);
    Warden.onNextRequest!((_w) => captures.push("first"));
    await rack.call(envWithParams());
    expect(captures).toEqual(["first"]);
    Warden.onNextRequest!((_w) => captures.push("second"));
    await rack.call(envWithParams());
    expect(captures).toEqual(["first", "second"]);
  });

  it("should remove the on_next_request items when test is reset", async () => {
    const rack = setupRack(app);
    Warden.onNextRequest!((_w) => captures.push("first"));
    Warden.testResetBang!();
    await rack.call(envWithParams());
    expect(captures).toEqual([]);
  });

  describe("asset requests", () => {
    it("should not execute on_next_request blocks if this is an asset request", async () => {
      const rack = setupRack(app);
      Warden.onNextRequest!((_w) => captures.push("first"));
      await rack.call(envWithParams("/assets/fun.gif"));
      expect(captures).toEqual([]);
    });
  });
});
