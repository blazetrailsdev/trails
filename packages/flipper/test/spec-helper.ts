import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { HTTP } from "@blazetrails/ruby-compat/net/http";
import { Net } from "@blazetrails/ruby-compat/net/protocol";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { afterEach, beforeEach, expect, it, type MockInstance, vi } from "vitest";
import { Telemetry } from "../lib/cloud/telemetry.js";
import type { DSL } from "../lib/dsl.js";
import type { Feature } from "../lib/feature.js";
import { Flipper } from "../lib/flipper.js";
import { NetConnectNotAllowedError } from "./support/webmock.js";

setEnv("FLIPPER_CLOUD_LOGGING_ENABLED", "false");

type Http = InstanceType<typeof HTTP>;

const netConnect = HTTP.prototype.request;
HTTP.prototype.request = async function (this: Http, req, ...args) {
  if (!["localhost", "127.0.0.1", "::1"].includes(this.address)) {
    throw new NetConnectNotAllowedError(
      `Real HTTP connections are disabled. Unregistered request: ${req.method} ${this.addrPort()}${req.path}`,
    );
  }
  return await netConnect.call(this, req, ...args);
};

let telemetryStub: MockInstance<Http["request"]>;

beforeEach(async () => {
  const request = HTTP.prototype.request;
  telemetryStub = vi.spyOn(HTTP.prototype, "request").mockImplementation(async function (
    this: Http,
    req,
    ...args
  ) {
    if (this.address === "www.flippercloud.io" && req.path === "/adapter/telemetry") {
      const response = new Net.HTTPOK("1.1", "200", "OK");
      return Object.assign(response, { _body: new Uint8Array(0), _read: true });
    }
    return await request.call(this, req, ...args);
  });
  await Telemetry.reset();
  await Flipper.Poller.reset();
  Flipper.unregisterGroups();
  Flipper.configuration = null;
});

afterEach(async () => {
  await Flipper.Poller.reset();
  await Telemetry.reset();
  telemetryStub.mockRestore();
});

type PercentageClass = new (value: unknown) => { value: number | bigint };

export function itShouldBehaveLikeAPercentage(describedClass: PercentageClass): void {
  it("initializes with value", () => {
    const percentage = new describedClass(12);
    expect(percentage.constructor).toBe(describedClass);
  });

  it("converts string values to integers when initializing", () => {
    const percentage = new describedClass("15");
    expect(percentage.value).toEqual(15);
  });

  it("has a value", () => {
    const percentage = new describedClass(19);
    expect(percentage.value).toEqual(19);
  });

  it("raises exception for value higher than 100", () => {
    expect(() => new describedClass(101)).toThrow(
      new ArgumentError("value must be a positive number less than or equal to 100, but was 101"),
    );
  });

  it("raises exception for negative value", () => {
    expect(() => new describedClass(-1)).toThrow(
      new ArgumentError("value must be a positive number less than or equal to 100, but was -1"),
    );
  });
}

export function aDslFeature(newDsl: () => DSL, methodName: "feature" | "get"): void {
  let dsl: DSL;
  let feature: Feature;

  beforeEach(() => {
    dsl = newDsl();
    feature = dsl[methodName]("stats");
  });

  it("returns instance of feature", () => {
    expect(feature).toBeInstanceOf(Flipper.Feature);
  });

  it("sets name", () => {
    expect(feature.name).toEqual("stats");
  });

  it("sets adapter", () => {
    expect(feature.adapter.name).toEqual(dsl.adapter.name);
  });

  it("sets instrumenter", () => {
    expect(feature.instrumenter).toEqualRuby(dsl.instrumenter);
  });

  it("memoizes the feature", () => {
    expect(dsl[methodName]("stats")).toBe(feature);
  });

  it("raises argument error if not string or symbol", () => {
    expect(() => dsl[methodName]({} as never)).toThrow(
      expect.objectContaining({
        name: "ArgumentError",
        message: expect.stringMatching(/must be a String or Symbol/),
      }),
    );
  });
}
