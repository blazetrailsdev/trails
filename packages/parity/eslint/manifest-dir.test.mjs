import { execFile } from "child_process";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { promisify } from "util";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { manifestPath, setManifestDir } from "./manifest-dir.mjs";

const PLUGIN = path.join(import.meta.dirname, "index.mjs");

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("manifestPath", () => {
  it("moves the generated manifests under PARITY_OUTPUT_DIR and leaves the committed ones", () => {
    setManifestDir("/repo/eslint");
    vi.stubEnv("PARITY_OUTPUT_DIR", "");
    expect(manifestPath("rails-private-methods.json")).toBe(
      "/repo/eslint/rails-private-methods.json",
    );
    vi.stubEnv("PARITY_OUTPUT_DIR", "/out/thor");
    expect(manifestPath("rails-private-methods.json")).toBe(
      "/out/thor/eslint/rails-private-methods.json",
    );
    expect(manifestPath("rails-deprecated-methods.json")).toBe(
      "/repo/eslint/rails-deprecated-methods.json",
    );
  });
});

describe("two configs in one process", () => {
  let dir;

  const seat = async (gem, method) => {
    await fs.mkdir(path.join(dir, gem, "lib"), { recursive: true });
    await fs.mkdir(path.join(dir, gem, "manifests"));
    await fs.writeFile(
      path.join(dir, gem, "manifests/rails-deprecated-methods.json"),
      JSON.stringify({ files: { "lib/a.js": [method] } }),
    );
    await fs.writeFile(
      path.join(dir, gem, "lib/a.js"),
      "export function one() {}\n\nexport function two() {}\n",
    );
    await fs.writeFile(
      path.join(dir, gem, "eslint.config.mjs"),
      `import blazetrails, { configureParityPlugin } from ${JSON.stringify(PLUGIN)};
configureParityPlugin({ eslintManifestDir: "manifests" }, import.meta.dirname);
export default [{ plugins: { blazetrails }, rules: { "blazetrails/rails-deprecated-jsdoc": "error" } }];
`,
    );
  };

  beforeAll(async () => {
    dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "parity-two-configs-")));
    await seat("outer", "one");
    await seat("outer/inner", "two");
  });

  afterAll(() => fs.rm(dir, { recursive: true, force: true }));

  it("lints each file against the manifests of its own config", async () => {
    const files = ["outer/inner/lib/a.js", "outer/lib/a.js"];
    const lint = `import { ESLint } from "eslint";
const results = await new ESLint({ cwd: ${JSON.stringify(dir)} }).lintFiles(${JSON.stringify(files)});
console.log(JSON.stringify(results.map((r) => r.messages.map((m) => m.message.split(" ")[0]))));`;
    const { stdout } = await promisify(execFile)("node", ["--input-type=module", "-e", lint], {
      cwd: import.meta.dirname,
    });
    expect(JSON.parse(stdout)).toEqual([["`two`"], ["`one`"]]);
  });
});
