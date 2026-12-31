import { AtomicFixnum } from "@blazetrails/ruby-compat/concurrent/atomic-fixnum";
import type { Map } from "@blazetrails/ruby-compat/concurrent/map";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { describe, expect, it } from "vitest";
import { Metric } from "../../../../lib/cloud/telemetry/metric.js";
import { MetricStorage } from "../../../../lib/cloud/telemetry/metric-storage.js";

function storageOf(metricStorage: MetricStorage): Map<Metric, AtomicFixnum> {
  return (metricStorage as unknown as { _storage: Map<Metric, AtomicFixnum> })._storage;
}

function hash(entries: [Metric, number][]): Hash<Metric, number> {
  const result = new Hash<Metric, number>();
  for (const [metric, value] of entries) result.set(metric, value);
  return result;
}

describe("Flipper::Cloud::Telemetry::MetricStorage", () => {
  describe("#increment", () => {
    it("increments the counter for the metric", () => {
      const metricStorage = new MetricStorage();
      const storage = storageOf(metricStorage);
      const metric = new Metric("search", true, 1696793160);
      const other = new Metric("search", false, 1696793160);

      metricStorage.increment(metric);
      expect(storage.get(metric)!.value).toBe(1);

      for (let i = 0; i < 5; i++) metricStorage.increment(metric);
      expect(storage.get(metric)!.value).toBe(6);

      metricStorage.increment(other);
      expect(storage.get(other)!.value).toBe(1);
    });
  });

  describe("#drain", () => {
    it("returns clears metrics and return hash", () => {
      const metricStorage = new MetricStorage();
      const storage = storageOf(metricStorage);
      storage.set(new Metric("search", true, 1696793160), new AtomicFixnum(10));
      storage.set(new Metric("search", false, 1696793161), new AtomicFixnum(15));
      storage.set(new Metric("plausible", true, 1696793162), new AtomicFixnum(25));
      storage.set(new Metric("administrator", true, 1696793164), new AtomicFixnum(1));
      storage.set(new Metric("administrator", false, 1696793164), new AtomicFixnum(24));

      const drained = metricStorage.drain();
      expect(drained.isFrozen()).toBeTruthy();
      expect(drained).toEqualRuby(
        hash([
          [new Metric("search", true, 1696793160), 10],
          [new Metric("search", false, 1696793161), 15],
          [new Metric("plausible", true, 1696793162), 25],
          [new Metric("administrator", true, 1696793164), 1],
          [new Metric("administrator", false, 1696793164), 24],
        ]),
      );
      expect(storage.keys()).toEqual([]);
    });
  });

  describe("#empty?", () => {
    it("returns true if empty", () => {
      const metricStorage = new MetricStorage();
      expect(metricStorage).toBeEmpty();
    });

    it("returns false if not empty", () => {
      const metricStorage = new MetricStorage();
      metricStorage.increment(new Metric("search", true, 1696793160));
      expect(metricStorage).not.toBeEmpty();
    });
  });
});
