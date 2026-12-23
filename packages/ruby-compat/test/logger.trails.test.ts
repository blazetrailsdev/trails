import { describe, expect, it } from "vitest";
import { Benchmark } from "../lib/benchmark.js";
import { Logger } from "../lib/logger.js";
import { rbObjInstanceVariables } from "../lib/object.js";
import { StringIO } from "../lib/string-io.js";

describe("Logger", () => {
  it("labels an UNKNOWN entry ANY", () => {
    const io = new StringIO();
    const logger = new Logger(io, {
      formatter: (severity: string, _t: Date, _p: unknown, msg: unknown) => `${severity} ${msg}\n`,
    });
    logger.unknown("x");
    expect(io.string()).toBe("ANY x\n");
  });

  it("coerces a Symbol or String level and rejects an unknown one", () => {
    const logger = new Logger(null, { level: ":warn" });
    expect(logger.level).toBe(Logger.WARN);
    logger.level = "ERROR";
    expect(logger.level).toBe(Logger.ERROR);
    expect(() => (logger.level = ":nope")).toThrow("invalid log level: nope");
  });

  it("renders a non-String progname with %s through the default Formatter", () => {
    const io = new StringIO();
    const logger = new Logger(io);
    logger.add(Logger.INFO, "m", 42);
    expect(io.string()).toMatch(/ INFO -- 42: m\n$/);
  });

  it("with_level overrides the level for the block", () => {
    const logger = new Logger(null);
    expect(logger.withLevel(":fatal", () => logger.level)).toBe(Logger.FATAL);
  });

  it("holds progname in @progname", () => {
    expect(rbObjInstanceVariables(new Logger(null))).toContain("@progname");
    expect(rbObjInstanceVariables(new Logger(null))).not.toContain("@_progname");
  });
});

describe("Logger::Formatter", () => {
  it("formats an exception's message once, then its backtrace", () => {
    const formatter = new Logger.Formatter() as unknown as { msg2str(msg: unknown): string };
    const error = new Error("boom");
    const lines = formatter.msg2str(error).split("\n");
    expect(lines[0]).toBe("boom (Error)");
    expect(lines.filter((line) => line.includes("boom"))).toHaveLength(1);
  });
});

describe("Benchmark.realtime", () => {
  it("answers elapsed seconds", () => {
    expect(Benchmark.realtime(() => 1)).toBeGreaterThanOrEqual(0);
  });
});
