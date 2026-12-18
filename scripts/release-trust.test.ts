import { describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "release/trust-dist-tags.mjs",
);

async function trust(failures: number) {
  const dir = await mkdtemp(path.join(tmpdir(), "release-trust-"));
  try {
    const npmDir = path.join(dir, "npm");
    await mkdir(path.join(npmDir, "lib/utils"), { recursive: true });
    await mkdir(path.join(npmDir, "node_modules/npm-registry-fetch/lib"), { recursive: true });
    await writeFile(
      path.join(npmDir, "lib/npm.js"),
      "export default class { async load() {} flatOptions = {} }",
    );
    await writeFile(
      path.join(npmDir, "lib/utils/auth.js"),
      "export default { otplease: (npm, opts, fn) => fn(opts) }",
    );
    await writeFile(
      path.join(npmDir, "node_modules/npm-registry-fetch/lib/index.js"),
      `let calls = 0;
const fetch = async () => {
  if (calls++ < ${failures}) {
    const error = new Error("404 Not Found - GET https://registry.npmjs.org/-/v1/done?authId=x");
    error.code = "E404";
    error.headers = { "set-cookie": ["__cf_bm=secret"] };
    throw error;
  }
  return [{ type: "github", permissions: ["manageDistTags"], claims: { repository: "blazetrailsdev/trails", workflow_ref: { file: "release.yml" } } }];
};
fetch.json = fetch;
export default fetch;`,
    );
    return await new Promise<{ code: number; out: string }>((resolve) =>
      execFile(
        "node",
        [SCRIPT, "--check", "@blazetrails/a"],
        { cwd: dir, env: { PATH: globalThis.process.env.PATH, NPM_DIR: npmDir } },
        (error, out, err) => resolve({ code: error ? Number(error.code) : 0, out: `${out}${err}` }),
      ),
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe("trust-dist-tags.mjs", () => {
  it("asks again once when an approval expires", async () => {
    const { code, out } = await trust(1);
    expect(out).toContain("approval 1 expired; asking again");
    expect(code).toBe(0);
  });

  it("fails with one line when the second approval expires, and logs no headers", async () => {
    const { code, out } = await trust(2);
    expect(code).toBe(1);
    expect(out).toMatch(/npm approval expired \(link issued \d\d:\d\d UTC, ~5 min lifetime\)/);
    expect(out).not.toContain("set-cookie");
    expect(out).not.toContain("secret");
  });
});
