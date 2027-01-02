import { afterEach, describe, expect, it } from "vitest";
import { setEnv } from "@blazetrails/ruby-compat";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Dir } from "@blazetrails/ruby-compat";
import { getOs } from "@blazetrails/ruby-compat/os-adapter";
import { DSL } from "../lib/dsl.js";

describe("DSL", () => {
  const prev = ENV["WEB_CONCURRENCY"];
  afterEach(() => setEnv("WEB_CONCURRENCY", prev));

  it("reads WEB_CONCURRENCY for workers", () => {
    setEnv("WEB_CONCURRENCY", "4");
    expect(new DSL().options.workers).toBe(4);
    setEnv("WEB_CONCURRENCY", "auto");
    expect(new DSL().options.workers).toBe(getOs().availableParallelism());
    setEnv("WEB_CONCURRENCY", undefined);
    expect(new DSL().options.workers).toBe(0);
  });

  it("raises for a thread count Puma refuses", () => {
    expect(() => new DSL().threads(0, 0)).toThrow(
      "The maximum number of threads (0) must be greater than 0",
    );
    expect(() => new DSL().threads(2, 1)).toThrow(
      "The minimum (2) number of threads must be less than or equal to the max (1)",
    );
  });

  it("records the puma.rb.tt calls", () => {
    const dsl = new DSL();
    dsl.threads("3", "3");
    dsl.port(3000);
    dsl.plugin("tmp_restart");
    dsl.pidfile("tmp/pids/server.pid");
    dsl.workers(2);
    expect(dsl.options).toMatchObject({
      minThreads: 3,
      maxThreads: 3,
      binds: ["tcp://0.0.0.0:3000"],
      plugins: ["tmp_restart"],
      pidfile: "tmp/pids/server.pid",
      workers: 2,
    });
  });

  it("records the worker check-in settings and rejects a timeout at or under the interval, as Puma's DSL does", () => {
    const dsl = new DSL();
    dsl.workerCheckInterval("10");
    dsl.workerTimeout(30);
    dsl.workerBootTimeout("90");
    expect(dsl.options).toMatchObject({
      workerCheckInterval: 10,
      workerTimeout: 30,
      workerBootTimeout: 90,
    });
    expect(() => dsl.workerTimeout(10)).toThrow(
      "The minimum worker_timeout must be greater than the worker reporting interval (10)",
    );
    expect(() => new DSL().workerTimeout(5)).toThrow("worker reporting interval (5)");
  });

  it("records the shutdown settings, as Puma's DSL does", () => {
    const dsl = new DSL();
    dsl.firstDataTimeout("40");
    dsl.workerShutdownTimeout("90");
    expect(dsl.options).toMatchObject({ firstDataTimeout: 40, workerShutdownTimeout: 90 });
    for (const [val, seconds] of [
      [undefined, -1],
      [":forever", -1],
      [":immediately", 0],
      ["1.5", 1.5],
      [3, 3],
    ] as const) {
      dsl.forceShutdownAfter(val);
      expect(dsl.options.forceShutdownAfter).toBe(seconds);
    }
    expect(() => dsl.forceShutdownAfter("soon")).toThrow('invalid value for Float(): "soon"');
  });

  it("records persistent_timeout as an integer number of seconds", () => {
    const dsl = new DSL();
    expect(dsl.options.persistentTimeout).toBeUndefined();
    dsl.persistentTimeout("30");
    expect(dsl.options.persistentTimeout).toBe(30);
  });

  it("finds config/puma/<environment>.ts before config/puma.ts, and an explicit -C overrides both", async () => {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "puma-config-")));
    fs.mkdirSync(path.join(root, "config/puma"), { recursive: true });
    fs.writeFileSync(path.join(root, "config/puma.ts"), "export default function () {}\n");
    await Dir.chdir(root, async () => {
      expect(await DSL.configFiles({ environment: "production" })).toEqual([
        path.join(root, "config/puma.ts"),
      ]);
      fs.writeFileSync(
        path.join(root, "config/puma/production.ts"),
        "export default function () {}\n",
      );
      expect(await DSL.configFiles({ environment: "production" })).toEqual([
        path.join(root, "config/puma/production.ts"),
      ]);
      expect(
        await DSL.configFiles({ environment: "production", configFiles: ["other.ts"] }),
      ).toEqual([path.join(root, "other.ts")]);
      expect(await DSL.configFiles({ configFiles: ["-"] })).toEqual([]);
      expect(await DSL.configFiles({ configFiles: "other.ts" })).toEqual([
        path.join(root, "other.ts"),
      ]);
    });
  });
});
