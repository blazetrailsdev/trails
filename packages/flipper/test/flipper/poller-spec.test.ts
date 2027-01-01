import { JSON } from "@blazetrails/ruby-compat/json";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import { rbObjId } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { Queue } from "@blazetrails/ruby-compat/queue";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Error as HttpError } from "../../lib/adapters/http/error.js";
import { Http } from "../../lib/adapters/http.js";
import type { DSL } from "../../lib/dsl.js";
import { Flipper } from "../../lib/flipper.js";
import { Noop } from "../../lib/instrumenters/noop.js";
import type { Poller } from "../../lib/poller.js";
import { type StubbedResponse, stubRequest } from "../support/webmock.js";

const url = "http://app.com/flipper";
const body = JSON.generate({
  features: [{ key: "polling", gates: [{ key: "boolean", value: true }] }],
});
const name = `poller.${Flipper.InstrumentationNamespace}`;

describe("Flipper::Poller", () => {
  let subject: Poller;
  let local: DSL;

  const stubFeatures = (...responses: [StubbedResponse, ...StubbedResponse[]]) =>
    stubRequest("GET", `${url}/features?exclude_gate_names=true`, ...responses);

  const build = (interval: number) => {
    subject = new Flipper.Poller({
      remoteAdapter: new Http({ url }),
      startAutomatically: false,
      interval,
    });
    local = Flipper.new(subject.adapter);
  };

  beforeEach(() => {
    stubFeatures({ body: JSON.generate({ features: [] }) });
    build(3600);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await subject.stop();
  });

  describe("#adapter", () => {
    it("always returns same memory adapter instance", () => {
      expect(subject.adapter).toBeInstanceOf(Flipper.Adapters.Memory);
      expect(rbObjId(subject.adapter)).toEqual(rbObjId(subject.adapter));
    });
  });

  describe("#sync", () => {
    it("syncs remote adapter to local adapter", async () => {
      stubFeatures({ body });

      expect(await local.isEnabled("polling")).toBe(false);
      await subject.sync();
      expect(await local.isEnabled("polling")).toBe(true);
    });

    describe("when poll-shutdown header is present", () => {
      beforeEach(() => {
        stubFeatures({ body, headers: { "poll-shutdown": "true" } });
      });

      it("stops the poller when poll-shutdown header is true", async () => {
        const stop = vi.spyOn(subject, "stop");
        await subject.sync();
        expect(stop).toHaveBeenCalledTimes(1);
      });

      it("prevents poller from restarting after shutdown", async () => {
        await subject.sync();

        const instrument = vi.spyOn(Noop, "instrument");
        await subject.start();
        expect(instrument).not.toHaveBeenCalled();
      });

      it("instruments the shutdown_requested event", async () => {
        const instrument = vi.spyOn(Noop, "instrument");

        await subject.sync();

        expect(instrument).toHaveBeenNthCalledWith(
          1,
          name,
          { operation: "poll" },
          expect.any(Function),
        );
        expect(instrument).toHaveBeenNthCalledWith(2, name, { operation: "shutdown_requested" });
        expect(instrument).toHaveBeenNthCalledWith(3, name, { operation: "stop" });
      });
    });

    describe("when poll-shutdown header is present on error response", () => {
      beforeEach(() => {
        stubFeatures({
          status: 404,
          body: JSON.generate({ error: "Not found" }),
          headers: { "poll-shutdown": "true" },
        });
      });

      it("stops polling even when sync fails with error response", async () => {
        await expect(subject.sync()).rejects.toThrow(HttpError);

        const instrument = vi.spyOn(Noop, "instrument");
        await subject.start();
        expect(instrument).not.toHaveBeenCalled();
      });
    });

    describe("when poll-shutdown header is false", () => {
      beforeEach(() => {
        stubFeatures({ body, headers: { "poll-shutdown": "false" } });
      });

      it("does not stop the poller", async () => {
        const stop = vi.spyOn(subject, "stop");
        await subject.sync();
        expect(stop).not.toHaveBeenCalled();
      });
    });

    describe("when poll-shutdown header is missing", () => {
      beforeEach(() => {
        stubFeatures({ body });
      });

      it("does not stop the poller", async () => {
        const stop = vi.spyOn(subject, "stop");
        await subject.sync();
        expect(stop).not.toHaveBeenCalled();
      });
    });

    describe("when poll-interval header is lower than initial interval", () => {
      beforeEach(() => {
        stubFeatures({ body, headers: { "poll-interval": "30" } });
      });

      it("uses the initial interval as minimum", async () => {
        expect(subject.interval).toEqual(3600.0);
        await subject.sync();
        expect(subject.interval).toEqual(3600.0);
      });
    });

    describe("when poll-interval header is below minimum", () => {
      beforeEach(() => {
        build(10);
        stubFeatures({ body, headers: { "poll-interval": "5" } });
      });

      it("enforces minimum poll interval", async () => {
        expect(subject.interval).toEqual(10.0);
        await subject.sync();
        expect(subject.interval).toEqual(Flipper.Poller.MINIMUM_POLL_INTERVAL);
      });
    });

    describe("when poll-interval header is higher than initial interval", () => {
      beforeEach(() => {
        build(20);
        stubFeatures({ body, headers: { "poll-interval": "60" } });
      });

      it("updates to the higher interval from header", async () => {
        expect(subject.interval).toEqual(20.0);
        await subject.sync();
        expect(subject.interval).toEqual(60.0);
      });
    });

    describe("when poll-interval header can decrease back to initial interval", () => {
      beforeEach(() => {
        build(10);
        stubFeatures(
          { body, headers: { "poll-interval": "60" } },
          { body, headers: { "poll-interval": "10" } },
        );
      });

      it("allows interval to go back down to initial after being increased", async () => {
        expect(subject.interval).toEqual(10.0);

        await subject.sync();
        expect(subject.interval).toEqual(60.0);

        await subject.sync();
        expect(subject.interval).toEqual(10.0);
      });
    });

    describe("when poll-interval header is missing", () => {
      beforeEach(() => {
        stubFeatures({ body });
      });

      it("does not change the interval", async () => {
        const originalInterval = subject.interval;
        await subject.sync();
        expect(subject.interval).toEqual(originalInterval);
      });
    });
  });

  describe("#start", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const withoutJitter = () =>
      vi.spyOn(subject as unknown as { jitter(): number }, "jitter").mockReturnValue(0);

    it("starts the poller thread", async () => {
      const instrument = vi.spyOn(Noop, "instrument");
      const run = vi.spyOn(subject, "run");
      const sync = vi.spyOn(subject, "sync").mockResolvedValue();
      await subject.start();
      await vi.advanceTimersByTimeAsync(31_000);
      expect(instrument).toHaveBeenCalledWith(name, { operation: "thread_start" });
      expect(run).toHaveBeenCalledTimes(1);
      expect(sync).toHaveBeenCalledTimes(1);
    });

    it("waits out the interval after a recent sync before polling again", async () => {
      vi.advanceTimersByTime(1_000);
      await subject.sync();
      const jitter = withoutJitter();
      const sync = vi.spyOn(subject, "sync").mockResolvedValue();

      await subject.start();
      await vi.advanceTimersByTimeAsync(3_599_000);
      expect(jitter).toHaveBeenCalledTimes(1);
      expect(sync).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2_000);
      expect(sync).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(3_597_000);
      expect(sync).toHaveBeenCalledTimes(1);
    });

    it("polls right away when it has never synced", async () => {
      const jitter = withoutJitter();
      const sync = vi.spyOn(subject, "sync").mockResolvedValue();

      await subject.start();
      await vi.advanceTimersByTimeAsync(10);
      expect(jitter).toHaveBeenCalledTimes(1);
      expect(sync).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(3_599_000);
      expect(sync).toHaveBeenCalledTimes(1);
    });

    it("keeps using its Mutex after a fork", async () => {
      const mutex = subject["_mutex"];
      vi.spyOn(Process, "pid", "get").mockReturnValue(Process.pid + 1);

      expect(mutex).toBeExactInstanceOf(Mutex);
      await expect(subject.start()).resolves.not.toThrow();
      expect(subject["_mutex"]).toBe(mutex);
    });

    it("updates its process state after a fork", async () => {
      const parentPid = subject["_pid"];
      vi.spyOn(Process, "pid", "get").mockReturnValue(parentPid + 1);

      await subject.start();
      expect(subject["_pid"]).toEqual(parentPid + 1);
    });

    it("does not expose the raw mutex", () => {
      expect(subject).not.toRespondTo("mutex");
    });

    describe("after shutdown_requested", () => {
      beforeEach(() => {
        stubFeatures({
          body: JSON.generate({ features: [] }),
          headers: { "poll-shutdown": "true" },
        });
      });

      it("does not start when shutdown was requested", async () => {
        await subject.sync();

        const instrument = vi.spyOn(Noop, "instrument");
        await subject.start();
        expect(instrument).not.toHaveBeenCalled();
      });

      it("allows starting after a fork", async () => {
        await subject.sync();

        vi.spyOn(Process, "pid", "get").mockReturnValue(Process.pid + 1);

        const instrument = vi.spyOn(Noop, "instrument");
        const run = vi.spyOn(subject, "run");
        const sync = vi.spyOn(subject, "sync").mockResolvedValue();
        await subject.start();
        await vi.advanceTimersByTimeAsync(31_000);
        expect(instrument).toHaveBeenCalledWith(name, { operation: "thread_start" });
        expect(run).toHaveBeenCalledTimes(1);
        expect(sync).toHaveBeenCalledTimes(1);
      });

      it("serializes a shutdown request with fork reset", async () => {
        vi.spyOn(Process, "pid", "get").mockReturnValue(Process.pid + 1);
        const mutex = subject["_mutex"];
        const started = new Queue<boolean>();
        await mutex.lock();

        const thread = new Thread(async () => {
          started.push(true);
          await subject["requestShutdown"]();
        });
        await started.pop();

        vi.useRealTimers();
        await Thread.pass();
        expect(thread.isAlive()).toBeTruthy();

        mutex.unlock();
        await thread.join(1);

        expect(subject["_pid"]).toEqual(Process.pid);
        expect(subject["_shutdownRequested"]).toBe(true);
      });

      // PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose" — asserts on a worker, a Mutex and Queues inherited through `fork`.
      it.skip("starts one fresh worker in a real forked child", () => {});
    });
  });
});
