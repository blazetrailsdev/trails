import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const packageDir = path.resolve(import.meta.dirname, "..");

function run(pidfile: string, body: string) {
  const script = `import "@blazetrails/activesupport/node";
const { Pidfile } = await import("${packageDir}/dist/supervisor/pidfile.js");
const { existsSync } = await import("node:fs");
const pidfile = new Pidfile(${JSON.stringify(pidfile)});
await pidfile.setup();
console.log(existsSync(${JSON.stringify(pidfile)}));
${body}`;
  return spawnSync(process.execPath, ["--input-type=module", "-e", script], {
    cwd: packageDir,
    encoding: "utf8",
  });
}

describe("SolidQueue::Supervisor::Pidfile", () => {
  let dir: string;
  let pidfile: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "solid-queue-pidfile-"));
    pidfile = path.join(dir, "supervisor.pid");
  });

  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("deletes the pidfile when the process exits", () => {
    const { stdout, stderr, status } = run(pidfile, "process.exit(3);");

    expect(stdout.trim(), stderr).toBe("true");
    expect(status).toBe(3);
    expect(fs.existsSync(pidfile)).toBe(false);
  });

  it("leaves the pidfile when the process exits with exit!", () => {
    const { stdout, stderr, status } = run(
      pidfile,
      `const { exitBang } = await import("@blazetrails/ruby-compat/process-adapter");
exitBang();`,
    );

    expect(stdout.trim(), stderr).toBe("true");
    expect(status).toBe(1);
    expect(fs.existsSync(pidfile)).toBe(true);
  });

  it("leaves the pidfile when another process set it up", () => {
    const { stdout, stderr, status } = run(pidfile, "pidfile.pid = 0;");

    expect(stdout.trim(), stderr).toBe("true");
    expect(status).toBe(0);
    expect(fs.existsSync(pidfile)).toBe(true);
  });
});
