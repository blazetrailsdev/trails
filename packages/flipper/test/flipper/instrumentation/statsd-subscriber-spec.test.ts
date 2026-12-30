import { Notifications } from "@blazetrails/activesupport";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import type { DSL } from "../../../lib/dsl.js";
import { Flipper } from "../../../lib/flipper.js";
import "../../../lib/instrumentation/statsd.js";
import { StatsdSubscriber } from "../../../lib/instrumentation/statsd-subscriber.js";
import "../../spec-helper.js";
import { FakeUDPSocket } from "../../support/fake-udp-socket.js";
import { captureOutput } from "../../support/spec-helpers.js";
import { Statsd } from "../../support/statsd.js";

describe("Flipper::Instrumentation::StatsdSubscriber", () => {
  let socket: FakeUDPSocket;
  let flipper: DSL;
  const user = new Flipper.Actor("1");

  beforeEach(() => {
    const memory = new Flipper.Adapters.Memory();
    const adapter = new Flipper.Adapters.Instrumented(memory, { instrumenter: Notifications });
    flipper = Flipper.new(adapter, { instrumenter: Notifications });
    socket = new FakeUDPSocket();
    StatsdSubscriber.client = new Statsd();
    Thread.current().set("statsd_socket", socket);
  });

  afterEach(() => {
    StatsdSubscriber.client = null;
    Thread.current().set("statsd_socket", null);
  });

  afterAll(() => {
    Notifications.unsubscribe("flipper");
  });

  function assertTimer(metric: string): void {
    const regex = new RegExp(`${regexpEscape(metric)}:\\d+\\|ms`);
    const result = socket.buffer.find((op) => regex.test(op[0])) ?? null;
    expect(result).not.toBeNull();
  }

  function assertCounter(metric: string): void {
    const result = socket.buffer.find((op) => op[0] === `${metric}:1|c`) ?? null;
    expect(result).not.toBeNull();
  }

  describe("for enabled feature", () => {
    it("updates feature metrics when calls happen", async () => {
      await flipper.get("stats").enable(user);
      assertTimer("flipper.feature_operation.enable");

      await flipper.get("stats").isEnabled(user);
      assertTimer("flipper.feature_operation.enabled");
      assertCounter("flipper.feature.stats.enabled");
    });
  });

  describe("for disabled feature", () => {
    it("updates feature metrics when calls happen", async () => {
      await flipper.get("stats").disable(user);
      assertTimer("flipper.feature_operation.disable");

      await flipper.get("stats").isEnabled(user);
      assertTimer("flipper.feature_operation.enabled");
      assertCounter("flipper.feature.stats.disabled");
    });
  });

  describe("for a named instance", () => {
    it("namespaces feature counters by instance", async () => {
      Flipper.configure((config) => {
        config.named("cross_app", (named) => {
          named.instrumenter = Notifications;
        });
      });

      await Flipper.named("cross_app").enable("stats");
      await Flipper.named("cross_app").isEnabled("stats");

      assertTimer("flipper.feature_operation.enabled");
      assertCounter("flipper.cross_app.feature.stats.enabled");
    });
  });

  it("updates adapter metrics when calls happen", async () => {
    await flipper.get("stats").enable(user);
    assertTimer("flipper.adapter.memory.enable");

    await flipper.get("stats").isEnabled(user);
    assertTimer("flipper.adapter.memory.get");

    await flipper.get("stats").disable(user);
    assertTimer("flipper.adapter.memory.disable");
  });

  for (const operation of [
    "synchronizer_call",
    "synchronizer_exception",
    "synchronizer_stale",
    "poller",
    "telemetry_error",
    "telemetry_retry",
  ]) {
    it(`ignores ${operation} events without printing`, async () => {
      const output = await captureOutput(() =>
        Notifications.instrument(`${operation}.flipper`, {}),
      );
      expect(output).toBe("");
      expect(socket.buffer).toEqual([]);
    });
  }

  describe("when client is nil", () => {
    beforeEach(() => {
      StatsdSubscriber.client = null;
    });

    it("does not raise error", async () => {
      await expect(flipper.get("stats").enable(user)).resolves.not.toThrow();
    });

    it("does not update metrics", async () => {
      await flipper.get("stats").enable(user);
      expect(socket.buffer).toEqual([]);
    });
  });
});
