import { AtomicFixnum } from "@blazetrails/ruby-compat/concurrent/atomic-fixnum";
import { groupBy } from "@blazetrails/ruby-compat/enumerable";
import type { Hash } from "@blazetrails/ruby-compat/hash";
import { Logger } from "@blazetrails/ruby-compat/logger";
import type { Mutex } from "@blazetrails/ruby-compat/mutex";
import { Net } from "@blazetrails/ruby-compat/net/protocol";
import { Queue } from "@blazetrails/ruby-compat/queue";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { rbFSleep, Thread } from "@blazetrails/ruby-compat/thread";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Configuration } from "../../../lib/cloud/configuration.js";
import type { Metric } from "../../../lib/cloud/telemetry/metric.js";
import { Telemetry } from "../../../lib/cloud/telemetry.js";
import { Flipper } from "../../../lib/flipper.js";
import { FakeBackoffPolicy } from "../../support/fake-backoff-policy.js";
import { stubRequest } from "../../support/webmock.js";

const TELEMETRY = "https://www.flippercloud.io/adapter/telemetry";

interface Internals {
  _pid: number;
  _mutex: Mutex;
  restartBang(): Promise<void>;
  startBang(): void;
  stopBang(): Promise<void>;
}
const internalsOf = (telemetry: Telemetry) => telemetry as unknown as Internals;

const record = async (telemetry: Telemetry, featureName = "foo", result = true) =>
  await telemetry.record(Flipper.Feature.InstrumentationName, {
    operation: "enabled?",
    feature_name: featureName,
    result,
  });

const metricsByKeyOf = (drained: Hash<Metric, number>) =>
  groupBy([...drained.keys()], (metric) => metric.key);

describe("Flipper::Cloud::Telemetry", () => {
  beforeEach(() => {
    stubRequest("GET", "https://www.flippercloud.io/adapter/features?exclude_gate_names=true", {
      body: "{}",
    });
  });

  it("phones home and does not update telemetry interval if missing", async () => {
    const stub = stubRequest("POST", TELEMETRY, { body: "{}" });

    const cloudConfiguration = new Configuration({ token: "test" });

    const telemetry = new Telemetry(cloudConfiguration);
    await record(telemetry);
    await telemetry.stop();

    expect(telemetry.interval).toEqual(60);
    expect(telemetry.timer.executionInterval).toEqual(60);
    expect(stub).toHaveBeenCalled();
  });

  it("phones home and updates telemetry interval if present", async () => {
    const stub = stubRequest("POST", TELEMETRY, {
      body: "{}",
      headers: { "telemetry-interval": "120" },
    });

    const cloudConfiguration = new Configuration({ token: "test" });

    const telemetry = new Telemetry(cloudConfiguration);
    await record(telemetry);
    await telemetry.stop();

    expect(telemetry.interval).toEqual(120);
    expect(telemetry.timer.executionInterval).toEqual(120);
    expect(stub).toHaveBeenCalled();
  });

  it("phones home and requests shutdown if telemetry-shutdown header is true", async () => {
    const stub = stubRequest("POST", TELEMETRY, {
      status: 404,
      body: "{}",
      headers: { "telemetry-shutdown": "true" },
    });

    const output = new StringIO();
    const cloudConfiguration = new Configuration({
      token: "test",
      logger: new Logger(output),
      loggingEnabled: true,
    });

    const telemetry = new Telemetry(cloudConfiguration);
    await record(telemetry);
    await telemetry.stop();
    expect(stub).toHaveBeenCalled();
    expect(output.string()).toMatch(
      /action=telemetry_shutdown message=The server has requested that telemetry be shut down./,
    );
  });

  it("phones home and does not shutdown if telemetry shutdown header is missing", async () => {
    const stub = stubRequest("POST", TELEMETRY, { status: 404, body: "{}" });

    const output = new StringIO();
    const cloudConfiguration = new Configuration({
      token: "test",
      logger: new Logger(output),
      loggingEnabled: true,
    });

    const telemetry = new Telemetry(cloudConfiguration);
    await record(telemetry);
    await telemetry.stop();
    expect(stub).toHaveBeenCalled();
    expect(output.string()).not.toMatch(
      /action=telemetry_shutdown message=The server has requested that telemetry be shut down./,
    );
  });

  it("can update telemetry interval from error", async () => {
    const stub = stubRequest("POST", TELEMETRY, {
      status: 500,
      body: "{}",
      headers: { "telemetry-interval": "120" },
    });

    const cloudConfiguration = new Configuration({ token: "test" });
    const telemetry = new Telemetry(cloudConfiguration);

    telemetry.submitter = async (drained) =>
      await new Telemetry.Submitter(cloudConfiguration, {
        backoffPolicy: new FakeBackoffPolicy(),
      }).call(drained);

    await record(telemetry);
    await telemetry.stop();

    expect(telemetry.interval).toEqual(120);
    expect(telemetry.timer.executionInterval).toEqual(120);
    expect(stub).toHaveBeenNthCalledWith(5, expect.anything(), expect.anything());
  });

  it("doesn't try to update telemetry interval from error if not response error", async () => {
    const stub = stubRequest("POST", TELEMETRY, {
      with: { headers: { "flipper-cloud-token": "non-response-error-test" } },
      raise: new Net.OpenTimeout(),
    });

    const cloudConfiguration = new Configuration({ token: "non-response-error-test" });
    const telemetry = new Telemetry(cloudConfiguration);

    telemetry.submitter = async (drained) =>
      await new Telemetry.Submitter(cloudConfiguration, {
        backoffPolicy: new FakeBackoffPolicy(),
      }).call(drained);

    await record(telemetry);
    await telemetry.stop();

    expect(telemetry.interval).toEqual(60);
    expect(telemetry.timer.executionInterval).toEqual(60);
    expect(stub).toHaveBeenCalledTimes(5);
  });

  describe("#record", () => {
    it("only restarts once when many threads detect the same fork", async () => {
      stubRequest("POST", TELEMETRY, { body: "{}" });

      const config = new Configuration({ token: "test" });
      const telemetry = new Telemetry(config);
      const internals = internalsOf(telemetry);

      try {
        const threadCount = 10;
        const restarts = new AtomicFixnum(0);
        const restartBang = internals.restartBang.bind(telemetry);
        vi.spyOn(internals, "restartBang").mockImplementation(async () => {
          restarts.increment();
          await restartBang();
        });

        internals._pid = -1;

        const mutex = internals._mutex;
        await mutex.lock();

        const threads = Array.from(
          { length: threadCount },
          () => new Thread(async () => await record(telemetry)),
        );

        try {
          await Timeout.timeout(5, null, null, async () => {
            while (!threads.every((thread) => thread.status === "sleep")) await rbFSleep(0.01);
          });
        } finally {
          mutex.unlock();
          await Timeout.timeout(5, null, null, async () => {
            for (const thread of threads) await thread.join();
          });
        }

        expect(restarts.value).toEqual(1);
      } finally {
        await telemetry.stop();
      }
    });

    it("blocks records from writing to old storage while fork restart is in progress", async () => {
      stubRequest("POST", TELEMETRY, { body: "{}" });

      const config = new Configuration({ token: "test" });
      const telemetry = new Telemetry(config);
      const internals = internalsOf(telemetry);

      try {
        const restartStopped = new Queue<boolean>();
        const restartResume = new Queue<boolean>();

        internals.restartBang = async () => {
          await internals.stopBang();
          restartStopped.push(true);
          await restartResume.pop();
          internals.startBang();
        };

        internals._pid = -1;

        const restartingThread = new Thread(async () => await record(telemetry, "during_restart"));

        let blockedRecordThread: Thread | null = null;
        try {
          await Timeout.timeout(5, null, null, async () => await restartStopped.pop());

          const blocked = (blockedRecordThread = new Thread(
            async () => await record(telemetry, "blocked_until_restarted"),
          ));

          await Timeout.timeout(5, null, null, async () => {
            while (blocked.status !== "sleep") await rbFSleep(0.01);
          });
        } finally {
          restartResume.push(true);
          await Timeout.timeout(5, null, null, async () => {
            await restartingThread.join();
            await blockedRecordThread?.join();
          });
        }

        const metricsByKey = metricsByKeyOf(telemetry.metricStorage.drain());
        expect([...metricsByKey.keys()].sort()).toEqual([
          "blocked_until_restarted",
          "during_restart",
        ]);
      } finally {
        await telemetry.stop();
      }
    });

    it("increments in metric storage", async () => {
      const config = new Configuration({ token: "test" });
      const telemetry = new Telemetry(config);
      try {
        await record(telemetry);
        await record(telemetry);
        await record(telemetry, "bar");
        await record(telemetry, "baz");
        await record(telemetry, "foo", false);

        const drained = telemetry.metricStorage.drain();
        const metricsByKey = metricsByKeyOf(drained);
        const sum = (metrics: Metric[]) =>
          metrics.reduce((total, metric) => total + drained.get(metric)!, 0);

        const fooTrueSum = sum(metricsByKey.get("foo")!.filter((metric) => metric.result));
        expect(fooTrueSum).toBe(2);
        const fooFalseSum = sum(metricsByKey.get("foo")!.filter((metric) => !metric.result));
        expect(fooFalseSum).toBe(1);

        const barTrueSum = sum(metricsByKey.get("bar")!);
        expect(barTrueSum).toBe(1);

        const bazTrueSum = sum(metricsByKey.get("baz")!);
        expect(bazTrueSum).toBe(1);
      } finally {
        await telemetry.stop();
      }
    });
  });
});
