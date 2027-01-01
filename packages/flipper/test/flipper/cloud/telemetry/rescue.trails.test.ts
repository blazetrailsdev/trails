import { Exception } from "@blazetrails/ruby-compat/exception";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Configuration } from "../../../../lib/cloud/configuration.js";
import { Metric } from "../../../../lib/cloud/telemetry/metric.js";
import { Submitter } from "../../../../lib/cloud/telemetry/submitter.js";
import { Telemetry } from "../../../../lib/cloud/telemetry.js";

interface Internals {
  postToPool(): void;
  postToCloud(drained: Hash<Metric, number>): Promise<void>;
}

describe("Flipper::Cloud::Telemetry rescues only a StandardError", () => {
  const fatal = new Exception("fatal");
  const raises = () => {
    throw fatal;
  };
  let configuration: Configuration;
  let telemetry: Telemetry;
  let drained: Hash<Metric, number>;

  beforeEach(() => {
    configuration = new Configuration({ token: "asdf" });
    telemetry = new Telemetry(configuration);
    drained = new Hash();
    drained.set(new Metric("search", true, 1696793160), 1);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await telemetry.stop();
  });

  it("raises any other Exception from postToPool", () => {
    vi.spyOn(telemetry.metricStorage, "drain").mockImplementation(raises);
    expect(() => (telemetry as unknown as Internals).postToPool()).toThrow(fatal);
  });

  it("raises any other Exception from postToCloud", async () => {
    telemetry.submitter = async () => raises();
    await expect((telemetry as unknown as Internals).postToCloud(drained)).rejects.toThrow(fatal);
  });

  it("raises any other Exception from toBody", async () => {
    const submitter = new Submitter(configuration);
    vi.spyOn(drained, Symbol.iterator).mockImplementation(raises);
    await expect(submitter.call(drained)).rejects.toThrow(fatal);
  });
});
