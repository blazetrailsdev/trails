import { spawn } from "child_process";
import * as fs from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { describe, expect, it, onTestFinished } from "vitest";
import { STEPS } from "../../../../scripts/build-templates.mjs";
import { buildDist } from "../support/isolation/build-dist.js";

const ROOT = join(import.meta.dirname, "../../../..");
const CHILD = "packages/trailties/test/support/isolation/child";

async function workspace(): Promise<string> {
  const root = await fs.realpath(await fs.mkdtemp(join(tmpdir(), "build-dist-")));
  onTestFinished(() => fs.rm(root, { recursive: true }));
  const files: Record<string, string> = {
    "tsconfig.json": JSON.stringify({ files: [], references: [{ path: "packages/probe" }] }),
    "packages/probe/tsconfig.json": JSON.stringify({
      compilerOptions: {
        composite: true,
        module: "Node16",
        outDir: "dist",
        rootDir: "lib",
        target: "ES2022",
        types: [],
      },
      include: ["lib"],
    }),
    "packages/probe/package.json": JSON.stringify({ name: "probe", type: "module" }),
    "packages/trailties/test/probe.test.ts": `import { expect, it } from "vitest";
import { probe } from "../../probe/lib/index.js";
it("reads the framework", () => { expect(probe).toBe(process.env.PROBE); });
`,
  };
  for (const [name, script] of [["tzinfo", "build:data"], ...STEPS])
    files[`packages/${name}/package.json`] = JSON.stringify({
      name,
      type: "module",
      scripts: { [script]: "true" },
    });
  for (const [file, text] of Object.entries(files)) {
    await fs.mkdir(join(root, file, ".."), { recursive: true });
    await fs.writeFile(join(root, file), text);
  }
  await fs.cp(join(ROOT, CHILD), join(root, CHILD), { recursive: true });
  await fs.mkdir(join(root, "scripts"));
  for (const script of ["typecheck.mjs", "tzinfo-data.mjs", "build-templates.mjs"])
    await fs.cp(join(ROOT, "scripts", script), join(root, "scripts", script));
  await fs.mkdir(join(root, "node_modules"));
  for (const name of [".bin", "typescript", "vitest"])
    await fs.symlink(join(ROOT, "node_modules", name), join(root, "node_modules", name));
  await fs.mkdir(join(root, "packages/probe/lib"));
  return root;
}

function runChild(root: string, probe: string): Promise<[status: number | null, stderr: string]> {
  const child = spawn(
    process.execPath,
    [
      "--import",
      join(root, CHILD, "hooks.mjs"),
      join(root, CHILD, "runner.mjs"),
      join(root, "packages/trailties/test/probe.test.ts"),
      "-t=^reads the framework$",
    ],
    {
      cwd: root,
      env: { ...process.env, ISOLATION_SETUP_FILES: "[]", PROBE: probe },
      stdio: ["ignore", "ignore", "pipe"],
    },
  );
  return new Promise((resolve, reject) => {
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    child.on("error", reject);
    child.on("close", (status) => resolve([status, stderr]));
  });
}

describe.skipIf(process.env.ISOLATION_DIST !== "1")("BuildDist", { timeout: 120_000 }, () => {
  it("shows an isolated child the lib file edited since the last run", async () => {
    const root = await workspace();
    const lib = join(root, "packages/probe/lib/index.ts");

    await fs.writeFile(lib, `export const probe: string = "first";\n`);
    await buildDist(root);
    expect(await runChild(root, "first")).toEqual([0, ""]);

    await fs.writeFile(lib, `export const probe: string = "second";\n`);
    expect((await runChild(root, "second"))[0]).toBe(1);
    await buildDist(root);
    expect(await runChild(root, "second")).toEqual([0, ""]);
  });

  it("raises with the compiler's errors when the build fails", async () => {
    const root = await workspace();
    await fs.writeFile(
      join(root, "packages/probe/lib/index.ts"),
      `export const probe: string = 1;\n`,
    );
    await expect(buildDist(root)).rejects.toThrow(/packages\/probe\/lib\/index\.ts.*error TS2322/);
  });
});
