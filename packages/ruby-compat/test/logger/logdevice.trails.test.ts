import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const logger = JSON.stringify(new URL("../../lib/logger.ts", import.meta.url).pathname);

describe("Logger::LogDevice where flock falls back to a lock file", { timeout: 60_000 }, () => {
  let dir: string;
  let log: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "logger-lock-"));
    log = join(dir, "log");
    mkdirSync(join(dir, "bin"));
  });

  afterEach(() => rmSync(dir, { recursive: true }));

  function run(body: string): { stdout: string; stderr: string } {
    const script = `
      import { Logger } from ${logger};
      const logger = new Logger(${JSON.stringify(log)}, 3, 200, { formatter: (_s, _t, _p, m) => m });
      ${body}
    `;
    return spawnSync(
      process.execPath,
      ["--import", "tsx", "--no-warnings", "--input-type=module", "-e", script],
      { env: { ...process.env, PATH: join(dir, "bin") }, encoding: "utf8" },
    );
  }

  it.skipIf(process.platform !== "linux")("rotates, and leaves no lock file behind", () => {
    const { stderr } = run(`for (let i = 0; i < 9; i++) logger.info("x".repeat(99) + "\\n");`);

    expect(stderr).toContain("creates a .lock file");
    expect(stderr).not.toMatch(/is held|failed/);
    expect(readdirSync(dir).sort()).toEqual(["bin", "log", "log.0", "log.1"]);
  });

  it.skipIf(process.platform !== "linux")("keeps logging past a leftover lock file", () => {
    writeFileSync(`${log}.lock`, "");
    const { stdout, stderr } = run(`
      const at = performance.now();
      for (let i = 0; i < 9; i++) logger.info("line " + i + "x".repeat(99) + "\\n");
      console.log(performance.now() - at < 10_000);
    `);

    expect(stdout).toBe("true\n");
    expect(stderr).toMatch(/log file .* is created without a lock/);
    expect(stderr.match(/log rotation skipped/g)!.length).toBeLessThan(6);
    expect(readdirSync(dir).sort()).toEqual(["bin", "log", "log.lock"]);
    expect(readFileSync(log, "utf8").match(/^line \d/gm)).toHaveLength(9);
  });

  it.each([
    ["once another process has rotated", `fs.renameSync(path, path + ".0");`],
    ["with a shift_age of now", `dev = new dev.constructor(path, { shiftAge: "now" });`],
  ])("skips one rotation past a leftover lock file %s", (_, setup) => {
    const { stderr } = run(`
      const [fs, path] = [await import("node:fs"), logger.logdev.filename];
      let dev = logger.logdev;
      dev.write("x".repeat(300));
      ${setup}
      for (const name of [path, path + ".lock"]) fs.appendFileSync(name, "");
      for (let i = 0; i < 5; i++) dev.write("x");
    `);

    expect(stderr.match(/log rotation skipped/g)).toHaveLength(1);
  });

  it("keeps logging, without a long wait, once the log file is deleted", () => {
    const { stdout, stderr } = run(`
      logger.info("x".repeat(300));
      (await import("node:fs")).unlinkSync(${JSON.stringify(log)});
      const at = performance.now();
      for (let i = 0; i < 3; i++) logger.info("x");
      console.log(performance.now() - at < 5_000);
    `);

    expect(stdout).toBe("true\n");
    expect(stderr.match(/log rotation inter-process lock failed/g)).toHaveLength(1);
  });
});
