import { spawn } from "node:child_process";
import { join } from "node:path";
import { expect, it } from "vitest";
import { RUNNER } from "../../trailties/test/support/isolation/plain-node-subprocess.js";

const packages = join(import.meta.dirname, "../..");
const setupFiles = [
  "vitest-matchers/lib/setup.ts",
  "activesupport/lib/testing/autorun.ts",
  "trailties/test/abstract-unit.ts",
  "vite-plugin-trails/test/support/plugin-host.ts",
].map((file) => join(packages, file));

it.each(["zeitwerk-integration.test.ts", "zeitwerk-integration.trails.test.ts"])(
  "%s passes with the application booted through the plugin",
  async (file) => {
    const [command, ...args] = RUNNER;
    const child = spawn(
      command,
      [...args, join(packages, "trailties/test/application", file), "-t=."],
      { env: { ...process.env, ISOLATION_SETUP_FILES: JSON.stringify(setupFiles) } },
    );
    let output = "";
    child.stdout.on("data", (chunk) => (output += String(chunk)));
    child.stderr.on("data", (chunk) => (output += String(chunk)));

    expect(await new Promise((resolve) => child.on("close", resolve)), output).toBe(0);
  },
  300_000,
);
