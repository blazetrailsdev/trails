import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, it } from "vitest";

it("loads outside a vitest run and still maps a suite to its TestCase", async () => {
  const script = `
    const { describe } = await import(${JSON.stringify(new URL("../../lib/testing/autorun.ts", import.meta.url).href)});
    console.log(describe({ name: "PostTest", suite: undefined }).name);
  `;
  const { stdout } = await promisify(execFile)(process.execPath, [
    "--import",
    new URL("../cache/file-store-lock-worker-loader.trails.mjs", import.meta.url).href,
    "--input-type=module",
    "--eval",
    script,
  ]);
  expect(stdout.trim()).toBe("PostTest");
}, 60_000);
