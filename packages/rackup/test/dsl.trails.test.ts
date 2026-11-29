import { afterEach, describe, expect, it } from "vitest";
import { setEnv } from "@blazetrails/ruby-compat";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { DSL } from "../lib/dsl.js";

describe("DSL", () => {
  const prev = ENV["WEB_CONCURRENCY"];
  afterEach(() => setEnv("WEB_CONCURRENCY", prev));

  it("reads WEB_CONCURRENCY for workers", () => {
    setEnv("WEB_CONCURRENCY", "4");
    expect(new DSL().options.workers).toBe(4);
    setEnv("WEB_CONCURRENCY", undefined);
    expect(new DSL().options.workers).toBe(0);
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
});
