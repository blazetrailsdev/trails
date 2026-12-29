import { afterAll, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { getProcessAdapter } from "@blazetrails/ruby-compat/process-adapter";

const PACKAGE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

describe("trails new --dev", () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "dev-app-install-")));
  const app = path.join(root, "my-app");
  const run = (cwd: string, command: string, ...args: string[]) => {
    const { status, stdout, stderr } = spawnSync(command, args, {
      cwd,
      encoding: "utf8",
      env: { ...process.env, CI: "true", NODE_ENV: "", TRAILS_ENV: "development" },
    });
    expect(status, stdout + stderr).toBe(0);
    return stdout;
  };

  afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

  it("installs, builds and boots on the checkout's packages with no manual edits", () => {
    const node = getProcessAdapter().execPath!();
    run(
      root,
      node,
      path.join(PACKAGE_DIR, "bin/trails.js"),
      ...["new", "my-app", "--dev", "--skip-git", "--skip-docker", "--skip-system-test"],
    );
    const trailties = path.join(app, "node_modules/@blazetrails/trailties");
    expect(fs.realpathSync(trailties)).toBe(fs.realpathSync(PACKAGE_DIR));

    run(app, "pnpm", "run", "build");
    expect(
      run(app, node, "bin/trails", "runner", "console.log(Trails.application.constructor.name)"),
    ).toContain("Application");
  }, 300_000);
});
