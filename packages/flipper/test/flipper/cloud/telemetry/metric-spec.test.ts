import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import { describe, expect, it } from "vitest";
import { Metric } from "../../../../lib/cloud/telemetry/metric.js";

describe("Flipper::Cloud::Telemetry::Metric", () => {
  it("has key, result and time", () => {
    const metric = new Metric("search", true, 1696793160);
    expect(metric.key).toEqual("search");
    expect(metric.result).toEqual(true);
    expect(metric.time).toEqual(1696793160);
  });

  it("clamps time to minute", () => {
    const metric = new Metric("search", true, 1696793204);
    expect(metric.time).toEqual(1696793160);
  });

  describe("#eql?", () => {
    it("returns true when key, time and result are the same", () => {
      const metric = new Metric("search", true, 1696793204);
      const other = new Metric("search", true, 1696793204);
      expect(metric.eql(other)).toBe(true);
    });

    it("returns false for other class", () => {
      const metric = new Metric("search", true, 1696793204);
      const other = {};
      expect(metric.eql(other)).toBe(false);
    });

    it("returns false for sub class", () => {
      const metric = new Metric("search", true, 1696793204);
      const other = new (class extends Metric {})("search", true, 1696793204);
      expect(metric.eql(other)).toBe(false);
    });

    it("returns false if key is different", () => {
      const metric = new Metric("search", true, 1696793204);
      const other = new Metric("other", true, 1696793204);
      expect(metric.eql(other)).toBe(false);
    });

    it("returns false if time is different", () => {
      const metric = new Metric("search", true, 1696793204);
      const other = new Metric("search", true, 1696793204 - 60 - 60);
      expect(metric.eql(other)).toBe(false);
    });

    it("returns true with different times if times are in same minute", () => {
      const metric = new Metric("search", true, 1696793204);
      const other = new Metric("search", true, 1696793206);
      expect(metric.eql(other)).toBe(true);
    });

    it("returns false if result is different", () => {
      const metric = new Metric("search", true, 1696793204);
      const other = new Metric("search", false, 1696793204);
      expect(metric.eql(other)).toBe(false);
    });
  });

  describe("#hash", () => {
    it("returns hash based on class, key, time and result", () => {
      const metric = new Metric("search", true, 1696793204);
      expect(metric.hash()).toEqual(rbHash([Metric, metric.key, metric.time, metric.result]));
    });
  });

  describe("#as_json", () => {
    it("returns key time and result", () => {
      const metric = new Metric("search", true, 1696793160);
      expect(metric.asJson()).toEqual({
        key: "search",
        result: true,
        time: 1696793160,
      });
    });

    it("can include other hashes", () => {
      const metric = new Metric("search", true, 1696793160);
      expect(metric.asJson({ with: { value: 2 } })).toEqual({
        key: "search",
        result: true,
        time: 1696793160,
        value: 2,
      });
    });
  });
});
