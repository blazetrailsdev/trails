import { describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { parse as parseYaml } from "yaml";
import { loadFailures } from "./release/registry-load.mjs";

const RELEASE = fileURLToPath(new URL("release", import.meta.url));
const run = promisify(execFile);
const release = (script: string, args: string[], env: Record<string, string> = {}) =>
  run("bash", [path.resolve(RELEASE, script), ...args], { env: { ...process.env, ...env } }).then(
    ({ stdout, stderr }) => ({ code: 0, stdout, stderr }),
    ({ code, stdout, stderr }) => ({ code, stdout, stderr }),
  );

async function inTmp<T>(files: Record<string, string>, block: (dir: string) => Promise<T>) {
  const dir = await mkdtemp(path.join(tmpdir(), "release-registry-"));
  try {
    for (const [file, text] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(dir, file)), { recursive: true });
      await writeFile(path.join(dir, file), text, { mode: 0o755 });
    }
    return await block(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe("bootstrapped-check.sh", () => {
  const CURL = `#!/bin/bash
url=\${!#}
url=\${url%%\\?*}
answer=$(grep -F "\${url#https://registry.npmjs.org/} " "$ANSWERS" | cut -d' ' -f2)
[ "$answer" != stall ] || { echo "$*" >> "$ANSWERS.log"; printf '\\n000'; exit 28; }
[ "$answer" != empty ] || { printf '\\n200'; exit 28; }
[ "$answer" != partial ] || { printf '{"versi\\n200'; exit 28; }
[ "$answer" != late ] || { echo >> "$ANSWERS.log"; [ "$(wc -l < "$ANSWERS.log")" -gt 1 ] || { printf '\\n000'; exit 28; }; }
[ "$answer" != 503 ] || { printf 'unavailable\\n503'; exit; }
[ -n "$answer" ] || { printf '"Not Found"\\n404'; exit; }
printf '{"version":"%s"}\\n200' "$answer"
`;
  const check = (answers: string) =>
    inTmp(
      {
        "bin/curl": CURL,
        answers: `@blazetrails%2ftrails/alpha 1.0.0\n@blazetrails%2ftrails/latest 1.0.0\n${answers}`,
        "tarballs/.keep": "",
      },
      async (dir) => {
        for (const name of ["added", "trails"]) {
          await mkdir(path.join(dir, name, "package"), { recursive: true });
          const manifest = JSON.stringify({ name: `@blazetrails/${name}`, version: "2.0.0" });
          await writeFile(path.join(dir, name, "package/package.json"), manifest);
          const tarball = path.join(dir, "tarballs", `${name}.tgz`);
          await run("tar", ["czf", tarball, "-C", path.join(dir, name), "package"]);
        }
        return await release("bootstrapped-check.sh", [path.join(dir, "tarballs")], {
          PATH: `${path.join(dir, "bin")}:${process.env.PATH}`,
          ANSWERS: path.join(dir, "answers"),
          ATTEMPTS: "1",
        });
      },
    );

  it("passes a first version that is live before the packument is", async () => {
    expect((await check("@blazetrails%2fadded/1.0.0 1.0.0\n")).code).toBe(0);
  });

  it("fails a package that has only the staged placeholder", async () => {
    const { code, stdout } = await check("@blazetrails%2fadded/latest 0.0.0-stage\n");
    expect(code).toBe(1);
    expect(stdout).toContain("::error::@blazetrails/added has only a staged publish that awaits");
  });

  it("fails a package that is not on npm", async () => {
    const { code, stdout } = await check("");
    expect(code).toBe(1);
    expect(stdout).toContain("::error::@blazetrails/added is not on npm");
    expect(stdout).not.toContain("@blazetrails/trails is");
  });

  it("fails at once with any other answer", async () => {
    const { code, stdout, stderr } = await check("@blazetrails%2fadded/latest 503\n");
    expect(code).toBe(1);
    expect(stderr).toContain(
      "::error::the registry answered 503 for @blazetrails/added@latest: unavailable",
    );
    expect(stdout).toBe("");
  });

  it("asks again after a request that times out", async () => {
    expect((await check("@blazetrails%2fadded/latest late\n")).code).toBe(0);
  });

  it.each([
    ["before the headers", "stall"],
    ["after the headers", "empty"],
    ["within the body", "partial"],
  ])("names the package whose requests all time out %s", async (_, answer) => {
    const { code, stderr } = await check(`@blazetrails%2fadded/latest ${answer}\n`);
    expect(code).toBe(1);
    expect(stderr).toContain(
      "::error::the registry answered nothing for @blazetrails/added@latest: ",
    );
  });
});

describe("release.yml's npm queries", () => {
  interface Step {
    run?: string;
  }

  const steps = async (job: string): Promise<Step[]> => {
    const workflow = new URL("../.github/workflows/release.yml", import.meta.url);
    return parseYaml(await readFile(workflow, "utf8")).jobs[job].steps;
  };

  it("give every `npm view` a timeout", async () => {
    const runs = [...(await steps("publish")), ...(await steps("latest"))].map((s) => s.run ?? "");
    const views = runs.join("\n").match(/^.*npm view .*$/gm)!;
    expect(views).toHaveLength(2);
    for (const view of views) expect(view).toMatch(/--fetch-timeout=\d+ --fetch-retries=\d/);
  });

  it.each([
    ["moves latest", "", 0, ""],
    [
      "names the package whose alpha is never served",
      "b",
      1,
      "::error::@x/b: alpha is unset after",
    ],
  ])("Point latest at the alpha %s", async (_, stalled, code, error) => {
    const script = (await steps("latest")).find((s) => s.run?.includes("dist-tag add"))!.run!;
    const result = await inTmp(
      {
        "bin/npm": `#!/bin/bash
[ "$1" != view ] || [ "$2" = "@x/$STALLED" ] || echo 1.0.0-alpha2
[ "$1" != dist-tag ] || echo "tagged $3"
`,
        "bin/sleep": "#!/bin/bash\n",
        "latest.sh": script,
        "a/package/package.json": JSON.stringify({ name: "@x/a" }),
        "b/package/package.json": JSON.stringify({ name: "@x/b" }),
      },
      async (dir) => {
        for (const name of ["a", "b"]) {
          const from = path.join(dir, name);
          await run("tar", ["czf", path.join(dir, `${name}.tgz`), "-C", from, "package"]);
        }
        return run("bash", ["latest.sh"], {
          cwd: dir,
          env: {
            ...process.env,
            PATH: `${path.join(dir, "bin")}:${process.env.PATH}`,
            GITHUB_REF_NAME: "v1.0.0-alpha2",
            STALLED: stalled,
          },
        }).then(
          ({ stdout }) => ({ code: 0, stdout }),
          ({ code, stdout }) => ({ code, stdout }),
        );
      },
    );
    expect(result.code).toBe(code);
    expect(result.stdout).toContain("tagged @x/a@1.0.0-alpha2");
    expect(result.stdout).toContain(error);
  });
});

describe("the checks that wait for npm", () => {
  const NPM = `#!/bin/bash
[ "$3" != dist-tags.alpha ] || echo 1.0.0-alpha2
`;
  const CURL = `#!/bin/bash
if [[ "$*" == *"Accept: application/vnd.npm.install-v1+json"*"/@x%2Fa" ]]; then
  [ "$METADATA" = missing ] && exit 22
  echo '{"versions":{"1.0.0":{"dist":{"tarball":"https://registry.npmjs.org/a.tgz"}}}}'
  exit 0
fi
[ "\${!#}" = https://registry.npmjs.org/a.tgz ] || exit 22
echo "$*" >> "$LOG"
[ "$TARBALL" = late ] && [ "$(wc -l < "$LOG")" -gt 1 ] && exit 0
[ -z "$TARBALL" ]
`;
  const check = (script: string, version: string, env: Record<string, string> = {}) =>
    inTmp(
      {
        "bin/npm": NPM,
        "bin/curl": CURL,
        "bin/sleep": "#!/bin/bash\n",
        "packages/a/package.json": JSON.stringify({ name: "@x/a" }),
        "packages/b/package.json": JSON.stringify({ name: "@x/b", private: true }),
      },
      async (dir) => {
        const copy = path.join(dir, "scripts/release", script);
        await cp(path.join(RELEASE, script), copy);
        if (env.MANIFEST) await writeFile(path.join(dir, "packages/a/package.json"), env.MANIFEST);
        return release(copy, [version], {
          PATH: `${path.join(dir, "bin")}:${process.env.PATH}`,
          LOG: path.join(dir, "log"),
          WAIT: "0",
          METADATA: "",
          TARBALL: "",
          ...env,
        });
      },
    );

  it("await-published.sh passes once metadata and tarball are served", async () => {
    expect(await check("await-published.sh", "1.0.0")).toMatchObject({ code: 0, stderr: "" });
  });

  it("await-published.sh waits for a tarball that is served after its metadata", async () => {
    const env = { TARBALL: "late", WAIT: "60" };
    expect(await check("await-published.sh", "1.0.0", env)).toMatchObject({ code: 0 });
  });

  it.each([
    ["metadata", { METADATA: "missing" }],
    ["tarball", { TARBALL: "missing" }],
  ])("await-published.sh names a package whose %s is never served", async (what, env) => {
    const { code, stderr } = await check("await-published.sh", "1.0.0", env);
    expect(code).toBe(1);
    expect(stderr).toBe(`npm does not serve 1.0.0 of:\n@x/a (${what})\n`);
  });

  it.each(["await-published.sh", "dist-tags-check.sh"])(
    "%s fails when the packages cannot be listed",
    async (script) => {
      expect((await check(script, "1.0.0-alpha2", { MANIFEST: "{" })).code).not.toBe(0);
    },
  );

  it("dist-tags-check.sh passes when the tag names the version", async () => {
    expect(await check("dist-tags-check.sh", "1.0.0-alpha2")).toMatchObject({ code: 0 });
  });

  it("dist-tags-check.sh names a stray tag when its time is up", async () => {
    const { code, stderr } = await check("dist-tags-check.sh", "1.0.0-alpha3");
    expect(code).toBe(1);
    expect(stderr).toContain("@x/a alpha is 1.0.0-alpha2");
  });
});

describe("rc-version.sh", () => {
  it.each([
    ["0.1.0-alpha0.19", "0.1.0-RC.alpha0.19.g8b4c841"],
    ["0.1.0", "0.1.0-RC.g8b4c841"],
  ])("names %s's rc below every alpha", async (version, rc) => {
    const { stdout } = await release("rc-version.sh", [version, "8b4c8410aa"]);
    expect(stdout).toBe(`${rc}\n`);
    expect([rc.slice(6), "alpha0", "alpha0.19"].sort()[0]).toBe(rc.slice(6));
  });
});

describe("generated-app-check.sh", () => {
  const installed = (name: string, version: string) => ({
    [`app/node_modules/.pnpm/@blazetrails+${name}@${version}/node_modules/@blazetrails/${name}/package.json`]:
      JSON.stringify({ name: `@blazetrails/${name}`, version }),
  });
  const check = (files: Record<string, string>, log = "      trails  vite:install\n") =>
    inTmp({ ...installed("trails", "1.0.0-alpha0.2"), ...files, log }, (dir) =>
      release("generated-app-check.sh", [
        "1.0.0-alpha0.2",
        path.join(dir, "app"),
        path.join(dir, "log"),
      ]),
    );

  it("passes an app that holds every package at the version", async () => {
    expect(await check(installed("turbo", "1.0.0-alpha0.2"))).toMatchObject({ code: 0 });
  });

  it("fails naming a package at another version", async () => {
    const { code, stderr } = await check(installed("turbo", "1.0.0-alpha0.2-rc.gabc"));
    expect(code).toBe(1);
    expect(stderr).toContain("@blazetrails/turbo@1.0.0-alpha0.2-rc.gabc");
  });

  it.each(["bin/trails aborted!", 'Unrecognized command "turbo:install"', "Node.js v26.13.0"])(
    "fails on an install step that printed %s",
    async (line) => {
      const { code, stderr } = await check({}, `      trails  turbo:install\n${line}\n`);
      expect(code).toBe(1);
      expect(stderr).toContain(line);
    },
  );
});

describe("registry-load.mjs", () => {
  const tsx = fileURLToPath(new URL(".", import.meta.resolve("tsx/package.json")));
  const source = { "lib/index.ts": "export const a: number = 1;" };
  const load = (files: Record<string, string>, dependencies = {}) => {
    const exports = { ".": "./lib/index.ts" };
    const manifest = JSON.stringify({ name: "@x/a", type: "module", exports, dependencies });
    const all = Object.entries({ ...files, "package.json": manifest });
    return inTmp(
      Object.fromEntries(all.map(([file, text]) => [`node_modules/@x/a/${file}`, text])),
      async (dir) => {
        await symlink(tsx, path.join(dir, "node_modules/tsx"));
        return loadFailures(path.join(dir, "node_modules/@x"));
      },
    );
  };

  it("loads a package that ships TypeScript source through its tsx", async () => {
    expect(await load(source, { tsx: "*" })).toEqual([]);
  });

  it("still reports such a package when it does not load", async () => {
    const broken = { "lib/index.ts": 'import "./missing.ts";' };
    expect(await load(broken, { tsx: "*" })).toEqual([expect.stringContaining("missing.ts")]);
  });

  it.each([
    ["does not depend on tsx", source, {}],
    ["has a dist", { ...source, "dist/index.js": "" }, { tsx: "*" }],
  ])("fails a package that exports a .ts file and %s", async (_name, files, dependencies) => {
    expect(await load(files, dependencies)).toEqual([
      expect.stringContaining("ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING"),
    ]);
  });
});
