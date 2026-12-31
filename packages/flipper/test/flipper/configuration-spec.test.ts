import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Flipper } from "../../lib/flipper.js";
import { StatsdSubscriber } from "../../lib/instrumentation/statsd-subscriber.js";
import { Statsd } from "../support/statsd.js";

const { Memory } = Flipper.Adapters;

describe("Flipper::Configuration", () => {
  let subject: InstanceType<typeof Flipper.Configuration>;
  beforeEach(() => {
    subject = new Flipper.Configuration();
  });

  describe("#adapter", () => {
    it("returns instance using Memory adapter", () => {
      expect(subject.adapter()).toBeInstanceOf(Memory);
    });

    it("can be set", () => {
      const instance = new Memory();
      expect(subject.adapter()).not.toBe(instance);
      subject.adapter(() => instance);
      expect(subject.adapter()).toBe(instance);
      expect(subject.default().adapter.adapter).toBe(instance);
    });
  });

  describe("#default", () => {
    it("returns instance using Memory adapter", () => {
      expect(subject.default()).toBeInstanceOf(Flipper.DSL);
      expect(subject.default().adapter.adapter).toBeInstanceOf(Memory);
    });

    it("can be set default", () => {
      const instance = Flipper.new(new Memory());
      expect(subject.default()).not.toBe(instance);
      subject.default(() => instance);
      expect(subject.default()).toBe(instance);
    });
  });

  describe("#statsd", () => {
    const statsd = new Statsd();

    afterEach(() => {
      StatsdSubscriber.client = null;
    });

    it("returns nil by default", () => {
      expect(subject.statsd).toBeNull();
    });

    it("can be set", async () => {
      await subject.setStatsd(statsd);
      expect(subject.statsd).toBe(statsd);
    });
  });
});
