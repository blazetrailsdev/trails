import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ArgumentError } from "../../lib/argument-error.js";
import { File } from "../../lib/file.js";
import { IO, STDERR, STDOUT } from "../../lib/io.js";
import { Logger } from "../../lib/logger.js";
import { TEMPORAL_METHOD_TABLE } from "../../lib/object.js";
import { stderr } from "../../lib/process-adapter.js";

const seat = TEMPORAL_METHOD_TABLE.Date;
const strftime = (time: Date, format: string) => {
  const [, Y, m, d, H, M, S] = /(....)-(..)-(..)T(..):(..):(..)/.exec(time.toISOString())!;
  const fields: Record<string, string> = { Y, m, d, H, M, S, F: `${Y}-${m}-${d}`, "6N": "000000" };
  return format.replace(/%(6N|\w)/g, (_, field: string) => fields[field]);
};
const local = (format: string) =>
  strftime(new Date(Date.now() - new Date().getTimezoneOffset() * 60_000), format);

const lib = (file: string) =>
  JSON.stringify(new URL(`../../lib/${file}`, import.meta.url).pathname);

async function runChild(args: string[], src: string, env = {}): Promise<string> {
  const script = `import { Logger } from ${lib("logger.ts")};
    import { TEMPORAL_METHOD_TABLE } from ${lib("object.ts")};
    import { utimesSync, writeFileSync } from "node:fs";
    TEMPORAL_METHOD_TABLE.Date = {
      ...TEMPORAL_METHOD_TABLE.Date,
      strftime: (time) => time.toISOString().slice(0, 10).replaceAll("-", ""),
    };
    const ARGV = process.argv.slice(1);
    ${src}`;
  const node = ["--import", "tsx", "--no-warnings", "--input-type=module", "-e", script, "--"];
  const child = spawn(process.execPath, [...node, ...args], { env: { ...process.env, ...env } });
  let stderr = "";
  child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
  const status = await new Promise((resolve) => child.on("close", resolve));
  expect([status, stderr]).toEqual([0, expect.any(String)]);
  return stderr;
}

const runChildren = async (n: number, args: string[], src: string) =>
  (await Promise.all(Array.from({ length: n }, () => runChild(args, src)))).join("");

const FAKE_TIME = `
  const [log] = ARGV;
  let now;
  const mktime = Date;
  globalThis.Date = class extends Date {
    constructor(...args) {
      super(...(args.length === 0 ? [now] : args));
    }
    static now() {
      return +now;
    }
  };
  const utime = (time) => utimesSync(log, time, time);
  const inspect = (time) => {
    const pad = (n) => String(n).padStart(2, "0");
    return [time.getFullYear(), pad(time.getMonth() + 1), pad(time.getDate())].join("-");
  };
  writeFileSync(log, "");
`;

beforeAll(() => void (TEMPORAL_METHOD_TABLE.Date = { ...seat, strftime }));
afterAll(() => void (TEMPORAL_METHOD_TABLE.Date = seat));

describe("TestLogDevice", () => {
  const d = (log: unknown, opt = {}) => new Logger.LogDevice(log, opt);
  const exist = (...names: string[]) => names.map((name) => File.isExist(name));
  let tmp: string;
  let filename: string;

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "logger-"));
    filename = join(tmp, "log");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    rmSync(tmp, { recursive: true });
  });

  it("test_initialize", () => {
    let logdev = d(STDERR);
    expect(logdev.dev).toBe(STDERR);
    expect(logdev.filename).toBeNull();
    expect(() => d(null)).toThrow(TypeError);

    logdev = d(filename);
    expect(File.isExist(filename)).toBe(true);
    expect((logdev.dev as File).sync).toBe(true);
    expect((logdev.dev as File).isBinmode()).toBe(false);
    expect(logdev.filename).toBe(filename);
    logdev.write("hello");
    logdev.close();

    logdev = d(filename);
    expect((logdev.dev as File).sync).toBe(true);
    expect((logdev.dev as File).isBinmode()).toBe(false);
    logdev.write("world");
    const logfile = File.read(filename);
    expect(logfile.split("\n")).toHaveLength(2);
    expect(logfile).toMatch(/^# Logfile created on \d{4}-.* by logger\.rb\/v1\.6\.0$/m);
    expect(logfile).toMatch(/^helloworld$/m);
    logdev.close();
  });

  it("test_write", () => {
    const [r, w] = IO.pipe();
    d(w).write("msg2\n\n");
    w.close();
    expect(Buffer.from(r.read() as Uint8Array).toString()).toBe("msg2\n\n");

    let written = "";
    vi.spyOn(stderr, "write").mockImplementation((s: unknown) => {
      written += String(s);
      return true;
    });
    const logdev = d({
      write() {
        throw new Error("disk is full");
      },
      close() {},
      stat: () => ({}),
    });
    logdev.write("hello");
    logdev.close();
    expect(written).toBe("log writing failed. disk is full\n");
  });

  it("test_close", () => {
    const [, w] = IO.pipe();
    const logdev = d(w);
    logdev.write("msg2\n\n");
    expect(w.isClosed()).toBe(false);
    logdev.close();
    expect(w.isClosed()).toBe(true);
  });

  it("test_reopen_io", () => {
    const logdev = d(STDERR);
    logdev.reopen();
    expect(logdev.dev).toBe(STDERR);
    expect(STDERR.isClosed()).toBe(false);
  });

  it("test_reopen_io_by_io", () => {
    const logdev = d(STDERR);
    logdev.reopen(STDOUT);
    expect(logdev.dev).toBe(STDOUT);
    expect(STDERR.isClosed()).toBe(false);
  });

  it("test_reopen_io_by_file", () => {
    const logdev = d(STDERR);
    logdev.reopen(filename);
    expect(File.isExist(filename)).toBe(true);
    expect(logdev.filename).toBe(filename);
    expect(STDERR.isClosed()).toBe(false);
    logdev.close();
  });

  it("test_reopen_file", () => {
    const logdev = d(filename);
    const oldDev = logdev.dev as File;
    logdev.reopen();
    expect(File.isExist(filename)).toBe(true);
    expect(logdev.filename).toBe(filename);
    expect(oldDev.isClosed()).toBe(true);
    logdev.close();
  });

  it("test_reopen_file_by_io", () => {
    const logdev = d(filename);
    const oldDev = logdev.dev as File;
    logdev.reopen(STDOUT);
    expect(logdev.dev).toBe(STDOUT);
    expect(logdev.filename).toBeNull();
    expect(oldDev.isClosed()).toBe(true);
  });

  it("test_reopen_file_by_file", () => {
    const logdev = d(filename);
    const oldDev = logdev.dev as File;
    const filename2 = `${filename}.2`;
    logdev.reopen(filename2);
    expect(File.isExist(filename2)).toBe(true);
    expect(logdev.filename).toBe(filename2);
    expect(oldDev.isClosed()).toBe(true);
    logdev.close();
  });

  it("test_shifting_size", () => {
    const names = [filename, ...[0, 1, 2, 3].map((i) => `${filename}.${i}`)];
    const shifted = (size: number, times: number) => {
      const logger = new Logger(filename, 4, size);
      const counts = Array.from({ length: times }, () => {
        logger.error("0".repeat(15));
        return exist(...names).filter(Boolean).length;
      });
      logger.close();
      for (const name of names) if (File.isExist(name)) File.unlink(name);
      return counts;
    };
    expect(shifted(100, 6)).toEqual([1, 2, 3, 4, 4, 4]);
    expect(shifted(150, 10)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 4, 4]);
  });

  it("test_shifting_age_variants", () => {
    for (const age of ["daily", "weekly", "monthly"]) {
      const logger = new Logger(filename, age);
      logger.info(age);
      logger.close();
    }
    expect(File.read(filename)).toMatch(/daily\n.*weekly\n.*monthly\n$/);
  });

  it("test_invalid_shifting_age", () => {
    expect(() => Logger.Period.nextRotateTime(new Date(), "invalid")).toThrow(ArgumentError);
    expect(() => Logger.Period.previousPeriodEnd(new Date(), "invalid")).toThrow(ArgumentError);
  });

  it("test_shifting_age", () => {
    const yyyymmdd = local("%Y%m%d");
    const names = [".", ".1", ".2"].map((n) => `${filename}.${yyyymmdd}${n === "." ? "" : n}`);
    const logger = new Logger(filename, "now");
    expect(exist(filename, ...names)).toEqual([true, false, false, false]);
    logger.info("0".repeat(15));
    expect(exist(filename, ...names)).toEqual([true, true, false, false]);
    logger.warn("0".repeat(15));
    expect(exist(filename, ...names)).toEqual([true, true, true, false]);
    logger.error("0".repeat(15));
    expect(exist(filename, ...names)).toEqual([true, true, true, true]);
    logger.close();
  });

  it("test_shifting_period_suffix", () => {
    for (const shiftPeriodSuffix of ["%Y-%m-%d", "%Y"]) {
      const logger = new Logger(filename, "now", 1048576, { shiftPeriodSuffix });
      const name = `${filename}.${local(shiftPeriodSuffix)}`;
      for (let i = 0; i < 3; i++) logger.info("0".repeat(15));
      expect(exist(filename, name, `${name}.1`, `${name}.2`)).toEqual([true, true, true, true]);
      logger.close();
    }
  });

  it("test_shifting_size_in_multiprocess", async () => {
    const stderr = await runChildren(
      2,
      [filename],
      `const logger = new Logger(ARGV[0], 4, 10);
       for (let i = 0; i < 10; i++) logger.info("0".repeat(15));`,
    );
    expect(stderr).not.toMatch(/log shifting failed/);
    expect(stderr).not.toMatch(/log writing failed/);
    expect(stderr).not.toMatch(/log rotation inter-process lock failed/);
  }, 60_000);

  it("test_shifting_age_in_multiprocess", async () => {
    const stderr = await runChildren(
      2,
      [filename],
      `const logger = new Logger(ARGV[0], "now");
       for (let i = 0; i < 10; i++) logger.info("0".repeat(15));`,
    );
    expect(stderr).not.toMatch(/log shifting failed/);
    expect(stderr).not.toMatch(/log writing failed/);
    expect(stderr).not.toMatch(/log rotation inter-process lock failed/);
  }, 60_000);

  it("test_open_logfile_in_multiprocess", async () => {
    const round = async (logfile: string) => {
      await runChildren(
        2,
        [logfile],
        `const logdev = new Logger.LogDevice(ARGV[0]);
         logdev.openLogfile(ARGV[0]);`,
      );
      expect(File.read(logfile).match(/# Logfile created on/g)).toHaveLength(1);
    };
    for (let i = 0; i < 20; i += 4) {
      await Promise.all([0, 1, 2, 3].map((j) => round(`${filename}_${i + j}`)));
    }
  }, 120_000);

  it("test_shifting_size_not_rotate_too_much", () => {
    d(filename).close();
    const headerSize = File.size(filename);
    File.unlink(filename);
    const message = `${"*".repeat(99)}\n`;
    const opt = { shiftAge: 1, shiftSize: headerSize + message.length * 3 - 1 };
    const logdev1 = d(filename, opt);
    const logdev2 = d(filename, opt);
    const identical = (name: string, logdev: typeof logdev1) =>
      File.isIdentical(name, logdev.dev as File);

    expect([identical(filename, logdev1), identical(filename, logdev2)]).toEqual([true, true]);
    for (let i = 0; i < 3; i++) logdev1.write(message);
    expect([identical(filename, logdev1), identical(filename, logdev2)]).toEqual([true, true]);
    logdev1.write(message);
    expect(identical(filename, logdev1)).toBe(true);
    expect(identical(`${filename}.0`, logdev2)).toBe(true);
    logdev2.write(message);
    expect([identical(filename, logdev1), identical(filename, logdev2)]).toEqual([true, true]);
    logdev1.write(message);
    expect([identical(filename, logdev1), identical(filename, logdev2)]).toEqual([true, true]);
    logdev1.close();
    logdev2.close();
  });

  it.each<[string, string, Date, Date, Date, string]>([
    [
      "test_shifting_midnight",
      "daily",
      new Date(2014, 0, 2),
      new Date(2014, 0, 2, 23, 59, 59, 999),
      new Date(2014, 0, 3, 1, 1, 1),
      "20140102",
    ],
    [
      "test_shifting_weekly",
      "weekly",
      new Date(2015, 11, 14, 0, 1, 1),
      new Date(2015, 11, 19, 12, 34, 56),
      new Date(2015, 11, 20, 0, 1, 1),
      "20151219",
    ],
    [
      "test_shifting_monthly",
      "monthly",
      new Date(2015, 11, 14, 0, 1, 1),
      new Date(2015, 11, 31, 12, 34, 56),
      new Date(2016, 0, 1, 0, 1, 1),
      "20151231",
    ],
  ])("%s", (_name, shiftAge, created, hello1, hello2, suffix) => {
    File.open(filename, "w").close();
    utimesSync(filename, created, created);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(hello1);
    const dev = d(filename, { shiftAge });
    dev.write("hello-1\n");
    vi.setSystemTime(hello2);
    dev.write("hello-2\n");
    dev.close();

    expect(File.read(filename)).toMatch(/hello-2/);
    expect(File.read(filename)).not.toMatch(/hello-1/);
    expect(File.read(`${filename}.${suffix}`)).toMatch(/hello-1/);
  });

  const shiftExistFile = (
    shiftAge: string,
    created: Date,
    opened: Date,
    hello1: Date,
    hello2: Date,
  ): string[] => {
    File.open(filename, "w").close();
    utimesSync(filename, created, created);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(opened);
    let dev = d(filename, { shiftAge });
    vi.setSystemTime(hello1);
    dev.write(`${local("%F %H:%M:%S")} hello-1\n`);
    dev.close();
    utimesSync(filename, hello1, hello1);

    vi.setSystemTime(hello2);
    dev = d(filename, { shiftAge });
    dev.write(`${local("%F %H:%M:%S")} hello-2\n`);
    dev.close();
    return readdirSync(tmp).filter((name) => name.startsWith("log."));
  };

  it("test_shifting_midnight_exist_file", () => {
    const hello1 = new Date(2014, 0, 2, 23, 59, 59, 999);
    shiftExistFile("daily", new Date(2014, 0, 2), hello1, hello1, new Date(2014, 0, 3, 1, 1, 1));

    const cont = File.read(filename);
    expect(cont).toMatch(/hello-2/);
    expect(cont).not.toMatch(/hello-1/);
    expect(File.isExist(`${filename}.20140102`)).toBe(true);
    expect(File.read(`${filename}.20140102`)).toMatch(/hello-1/);
  });

  it("test_shifting_weekly_exist_file", () => {
    const opened = new Date(2015, 11, 14, 0, 1, 1);
    const hello1 = new Date(2015, 11, 19, 12, 34, 56);
    const hello2 = new Date(2015, 11, 20, 0, 1, 1);
    const logs = shiftExistFile("weekly", opened, opened, hello1, hello2);

    let cont = File.read(filename);
    expect(cont).toMatch(/hello-2/);
    expect(cont).not.toMatch(/hello-1/);
    expect(logs).toHaveLength(1);
    cont = File.read(join(tmp, logs[0]));
    expect(cont).toMatch(/hello-1/);
    expect(/^[-\d]+/m.exec(cont)?.[0]).toBe("2015-12-19");
    expect(/\d+$/.exec(logs[0])?.[0]).toBe("20151219");
  });

  it("test_shifting_monthly_exist_file", () => {
    const opened = new Date(2015, 11, 14, 0, 1, 1);
    const hello1 = new Date(2015, 11, 31, 12, 34, 56);
    const hello2 = new Date(2016, 0, 1, 0, 1, 1);
    const logs = shiftExistFile("monthly", opened, opened, hello1, hello2);

    let cont = File.read(filename);
    expect(cont).toMatch(/hello-2/);
    expect(cont).not.toMatch(/hello-1/);
    expect(logs).toHaveLength(1);
    cont = File.read(join(tmp, logs[0]));
    expect(cont).toMatch(/hello-1/);
    expect(/^[-\d]+/m.exec(cont)?.[0]).toBe("2015-12-31");
    expect(/\d+$/.exec(logs[0])?.[0]).toBe("20151231");
  });

  it("test_shifting_dst_change", async () => {
    await runChild(
      [filename],
      `${FAKE_TIME}
       now = new mktime(2014, 2, 30, 0, 1, 1);
       utime(now);

       const dev = new Logger.LogDevice(log, { shiftAge: "daily" });
       dev.write(inspect(now) + " hello-1\\n");
       utime(new mktime(2014, 2, 30, 0, 2, 3));

       now = new mktime(2014, 2, 31, 0, 1, 1);
       dev.write(inspect(now) + " hello-2\\n");
       utime(now);
       dev.close();`,
      { TZ: "Europe/London" },
    );
    const cont = File.read(filename);
    expect(cont).toMatch(/hello-2/);
    expect(cont).not.toMatch(/hello-1/);
    expect(File.isExist(`${filename}.20140330`)).toBe(true);
  }, 60_000);

  it("test_shifting_weekly_dst_change", async () => {
    await runChild(
      [filename],
      `${FAKE_TIME}
       now = new mktime(2015, 9, 25, 0, 1, 1);
       utime(now);

       const dev = new Logger.LogDevice(log, { shiftAge: "weekly" });
       dev.write(inspect(now) + " hello-1\\n");
       utime(now);
       dev.close();`,
      { TZ: "Europe/London" },
    );
    expect(File.read(filename)).toMatch(/hello-1/);
  }, 60_000);

  it("test_shifting_monthly_dst_change", async () => {
    await runChild(
      [filename],
      `${FAKE_TIME}
       now = new mktime(Date.UTC(2016, 8, 1, 0, 1, 1));
       utime(now);

       const dev = new Logger.LogDevice(log, { shiftAge: "monthly" });

       now = new mktime(Date.UTC(2016, 8, 8, 7, 6, 5));
       dev.write(inspect(now) + " hello-1\\n");
       utime(now);

       now = new mktime(Date.UTC(2016, 9, 9, 8, 7, 6));
       dev.write(inspect(now) + " hello-2\\n");
       utime(now);

       now = new mktime(Date.UTC(2016, 9, 9, 8, 7, 7));
       dev.write(inspect(now) + " hello-3\\n");
       utime(now);
       dev.close();`,
      { TZ: "Europe/London" },
    );
    let cont = File.read(filename);
    expect(cont).toMatch(/hello-2/);
    expect(cont).not.toMatch(/hello-1/);
    const logs = readdirSync(tmp).filter((name) => name.startsWith("log."));
    expect(logs).toHaveLength(1);
    cont = File.read(join(tmp, logs[0]));
    expect(cont).toMatch(/hello-1/);
    expect(/^[-\d]+/m.exec(cont)?.[0]).toBe("2016-09-08");
    expect(/\d+$/.exec(logs[0])?.[0]).toBe("20160930");
  }, 60_000);
});
