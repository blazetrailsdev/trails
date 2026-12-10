import { spawn } from "node:child_process";
import { cp, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const pkg = join(import.meta.dirname, "../..");
const fixtures = join(pkg, "test/fixtures");

async function runSpike(): Promise<Record<string, any>> {
  const root = join(
    pkg,
    "tmp",
    `vite-runner-spike-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  await mkdir(join(pkg, "tmp"), { recursive: true });
  await cp(join(fixtures, "boot-app"), root, { recursive: true });
  await cp(join(fixtures, "vite-runner-spike/spike-entry.js"), join(root, "config/spike-entry.js"));
  try {
    const child = spawn(
      process.execPath,
      ["--expose-gc", join(fixtures, "vite-runner-spike/driver.mjs"), root],
      { cwd: root, env: { ...process.env, TRAILS_ENV: "test" } },
    );
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    const code = await new Promise<number | null>((done) => child.on("close", done));
    expect(code, stderr).toBe(0);
    return JSON.parse(stdout.trim().split("\n").at(-1)!);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

describe("Vite server module runner spike", () => {
  it("boots, shares the framework, reloads without the entry, and serves vitest", async () => {
    const result = await runSpike();

    expect(result.request).toEqual({ status: 200, body: "set at boot" });
    expect(result.identity).toEqual({ Trails: true, TopLevel: true, Registry: true, yaml: true });

    expect(result.hotUpdateSeen).toBe(true);
    expect(result.entryRunsAfterEdit).toBe(1);

    expect(result.reload).toEqual({
      newPost: true,
      seatedIsExported: true,
      superclassEdited: true,
      zeitwerkIds: [],
      entryRuns: 1,
      oldCollected: true,
    });

    expect(result.freshUrlEvaluations).toBe(2);

    expect(result.vitestFiles).toBe(1);
    expect(result.vitestFailed).toBe(0);
  }, 120_000);
});
