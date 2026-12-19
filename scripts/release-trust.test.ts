import { describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "release/trust-dist-tags.mjs",
);

const OURS = (permissions: string[]) =>
  JSON.stringify([
    {
      id: "1",
      type: "github",
      permissions,
      claims: { repository: "blazetrailsdev/trails", workflow_ref: { file: "release.yml" } },
    },
  ]);

const EXPIRED = `Object.assign(new Error("404 Not Found - GET https://registry.npmjs.org/-/v1/done?authId=x"), { code: "E404", headers: { "set-cookie": ["__cf_bm=secret"] } })`;

async function trust(args: string[], answers: Record<string, string[]>) {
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
      `const answers = { ${Object.entries(answers)
        .map(([method, list]) => `${method}: [${list.join(", ")}]`)
        .join(", ")} };
const fetch = async (uri, { method }) => {
  const answer = answers[method].shift();
  if (answer instanceof Error) throw answer;
  return answer;
};
fetch.json = fetch;
export default fetch;`,
    );
    const state = path.join(dir, "trusted");
    const result = await new Promise<{ code: number; out: string }>((resolve) =>
      execFile(
        "node",
        [SCRIPT, ...args],
        {
          cwd: dir,
          env: { PATH: globalThis.process.env.PATH, NPM_DIR: npmDir, TRUSTED_STATE: state },
        },
        (error, out, err) => resolve({ code: error ? Number(error.code) : 0, out: `${out}${err}` }),
      ),
    );
    return { ...result, state: await readFile(state, "utf8").catch(() => null) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe("trust-dist-tags.mjs", () => {
  it("asks again once when an approval expires", async () => {
    const { code, out } = await trust(["--check", "@blazetrails/a"], {
      GET: [EXPIRED, OURS(["manageDistTags"])],
    });
    expect(out).toContain("approval 1 expired; asking again");
    expect(code).toBe(0);
  });

  it("fails with one line when the second approval expires, and logs no headers", async () => {
    const { code, out } = await trust(["--check", "@blazetrails/a", "@blazetrails/b"], {
      GET: [EXPIRED, EXPIRED],
    });
    expect(code).toBe(1);
    expect(out).toMatch(
      /^::release-time \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ\napproval 1 expired; asking again\n::release-time \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ\n@blazetrails\/a: npm approval expired \(link issued \d\d:\d\d UTC, ~5 min lifetime\)\n$/,
    );
    expect(out).not.toContain("secret");
    expect(out).not.toContain("Every package");
  });

  it("stops at the first failed check instead of failing every package", async () => {
    const { code, out } = await trust(["--check", "@blazetrails/a", "@blazetrails/b"], {
      GET: ['Object.assign(new Error("401 Unauthorized\\nmore"), { code: "E401" })'],
    });
    expect(code).toBe(1);
    expect(out).toMatch(
      /^::release-time \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ\n@blazetrails\/a: 401 Unauthorized\n$/,
    );
  });

  it("restores the old configuration when the replacement's approval expires", async () => {
    const { code, out, state } = await trust(["@blazetrails/a", "@blazetrails/b"], {
      GET: [OURS([])],
      DELETE: ["null"],
      POST: [EXPIRED, EXPIRED, "null"],
    });
    expect(code).toBe(1);
    expect(out).toContain("restoring the old configuration");
    expect(out).toContain("@blazetrails/a: npm approval expired");
    expect(out).not.toContain("@blazetrails/b");
    expect(state).toBe("\n");
  });
});
