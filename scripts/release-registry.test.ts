import { describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { loadFailures } from "./release/registry-load.mjs";

const SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const run = promisify(execFile);
const release = (script: string, args: string[], env: Record<string, string> = {}) =>
  run("bash", [path.join(SCRIPTS, "release", script), ...args], {
    env: { ...process.env, ...env },
  }).then(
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
[ "$answer" != 503 ] || { printf 'unavailable\\n503'; exit; }
[ -n "$answer" ] || { printf '"Not Found"\\n404'; exit; }
printf '{"version":"%s"}\\n200' "$answer"
`;
  const check = (answers: string) =>
    inTmp(
      {
        "bin/curl": CURL,
        "bin/npm": "#!/bin/sh\necho 'npm error code E404' >&2; exit 1\n",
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

  it("passes when every package has a real version", async () => {
    expect((await check("@blazetrails%2fadded/latest 1.0.0\n")).code).toBe(0);
  });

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

  it.each(["bin/trails aborted!", 'Unrecognized command "turbo:install"'])(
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
    const manifest = { name: "@x/a", type: "module", exports: "./lib/index.ts", dependencies };
    const all = {
      ...files,
      "package.json": JSON.stringify({ ...manifest, exports: { ".": manifest.exports } }),
    };
    const at = (file: string) => `node_modules/@x/a/${file}`;
    return inTmp(
      Object.fromEntries(Object.entries(all).map(([file, text]) => [at(file), text])),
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
