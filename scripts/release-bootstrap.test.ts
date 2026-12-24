import { describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "release/bootstrap-packages.sh",
);

const STUB = (log: string) => `#!/usr/bin/env bash
echo "$(basename "$0") $*" >> ${log}
case "$(basename "$0") $1" in
  "git describe") case "\${!#}" in *^) echo v0.0.9 ;; *) echo v0.1.0 ;; esac ;;
  "git status") ;;
  "curl "*) case "\${!#}" in
      */@blazetrails%2ftrails/0.1.0*) echo \${TAG_STATUS:-200} ;;
      */@blazetrails%2ftrails/*) echo 200 ;;
      *) echo \${CURL_STATUS:-200} ;;
    esac ;;
  "pnpm pack") echo /tmp/pkg.tgz ;;
  "pnpm "*) ;;
  "npm whoami") [ -z "\${LOGGED_OUT:-}" ] || exit 1
    [ -n "\${EXPIRING:-}" ] || { echo "npm asked for auth" >&2; exit 1; } ;;
  "npm login")
    n=$(( $(cat "$EXPIRING" 2>/dev/null || echo 0) + 1 )); echo $n > "$EXPIRING"
    [ $n -gt \${EXPIRES:-0} ] && { rm "$EXPIRING"; export EXPIRES=0; exit 0; }
    echo "npm error Exit handler never called!" >&2; exit 1 ;;
  "npm pkg") [ -n "\${EXPIRING:-}" ] || { echo "npm asked for auth" >&2; exit 1; } ;;
  "npm publish")
    [ -z "\${CRASHES:-}" ] || { echo "npm error Exit handler never called!" >&2; exit 1; }
    [ -n "\${EXPIRING:-}" ] || { echo "npm asked for auth" >&2; exit 1; }
    n=$(( $(cat "$EXPIRING" 2>/dev/null || echo 0) + 1 )); echo $n > "$EXPIRING"
    [ $n -gt \${EXPIRES:-0} ] && exit 0
    echo "npm error 404 Not Found - GET https://registry.npmjs.org/-/v1/done?authId=x" >&2; exit 1 ;;
  "npm "*) echo "npm asked for auth" >&2; exit 1 ;;
esac
`;

async function bootstrap(args: string[], trusted: string[], env: Record<string, string> = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), "release-bootstrap-"));
  try {
    const bin = path.join(dir, "bin");
    const log = path.join(dir, "calls.log");
    await mkdir(bin);
    await mkdir(path.join(dir, "scripts/release"), { recursive: true });
    await copyFile(SCRIPT, path.join(dir, "scripts/release/bootstrap-packages.sh"));
    for (const name of ["a", "b"]) {
      await mkdir(path.join(dir, "packages", name), { recursive: true });
      await writeFile(
        path.join(dir, "packages", name, "package.json"),
        JSON.stringify({ name: `@blazetrails/${name}` }, null, 2),
      );
    }
    await writeFile(path.join(dir, "scripts/release/trust-dist-tags.sh"), "#!/bin/sh\n");
    await chmod(path.join(dir, "scripts/release/trust-dist-tags.sh"), 0o755);
    for (const tool of ["git", "curl", "npm", "pnpm"]) {
      await writeFile(path.join(bin, tool), STUB(log));
      await chmod(path.join(bin, tool), 0o755);
    }
    const state = path.join(dir, "trusted");
    await writeFile(state, trusted.map((n) => `${n}\n`).join(""));
    let code = 0;
    const stdout = await new Promise<string>((resolve, reject) =>
      execFile(
        "bash",
        [
          "-c",
          'PATH="$1:$PATH" TRUSTED_STATE="$2" EXPIRING="$3" CURL_STATUS="$4" EXPIRES="$5" LOGGED_OUT="$6" CRASHES="$7" TAG_STATUS="$8" exec bash "${@:9}"',
          "_",
          bin,
          state,
          env.EXPIRES ? path.join(dir, "publishes") : "",
          env.EXPIRES ? "404" : "200",
          env.EXPIRES ?? "0",
          env.LOGGED_OUT ?? "",
          env.CRASHES ?? "",
          env.TAG_STATUS ?? "",
          path.join(dir, "scripts/release/bootstrap-packages.sh"),
          ...args,
        ],
        (error, out, err) =>
          error && !env.EXPIRES
            ? reject(new Error(`${out}${err}`))
            : ((code = error ? Number(error.code) : 0), resolve(`${out}${err}`)),
      ),
    );
    const calls = (await readFile(log, "utf8")).split("\n");
    return { code, stdout, calls, npm: calls.filter((c) => c.startsWith("npm ")) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe("bootstrap-packages.sh", () => {
  const all = ["@blazetrails/a", "@blazetrails/b"];

  it("asks npm nothing when nothing is new and every Trusted Publisher is confirmed", async () => {
    const { stdout, npm } = await bootstrap([], all);
    expect(npm).toEqual([]);
    expect(stdout).toContain("npm is not asked anything");
  });

  it("asks npm nothing on a dry run, and names the packages a real run would check", async () => {
    const { stdout, npm } = await bootstrap(["--dry-run"], ["@blazetrails/a"]);
    expect(npm).toEqual([]);
    expect(stdout).toContain("Trusted Publisher not yet confirmed for: @blazetrails/b");
  });

  it("asks again once when an npm approval expires", async () => {
    const { code, stdout } = await bootstrap([], all, { EXPIRES: "1" });
    expect(code).toBe(0);
    expect(stdout).toContain("approval 1 expired; asking again");
    expect(stdout.match(/^::release-time \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/gm)).toHaveLength(3);
    expect(stdout).not.toContain("::release-error");
  });

  it("fails with one line when the second npm approval expires", async () => {
    const { code, stdout, npm } = await bootstrap([], all, { EXPIRES: "9" });
    expect(code).not.toBe(0);
    expect(stdout).toMatch(
      /^::release-error npm approval expired unapproved \(link issued \d\d:\d\d UTC, ~5 min lifetime\)$/m,
    );
    expect(npm.filter((c) => c.startsWith("npm publish"))).toHaveLength(2);
  });

  it("does not repeat a publish npm crashed in", async () => {
    const { code, stdout, npm } = await bootstrap([], all, { EXPIRES: "1", CRASHES: "1" });
    expect(code).not.toBe(0);
    expect(stdout).not.toContain("asking again");
    expect(stdout).not.toContain("::release-error");
    expect(npm.filter((c) => c.startsWith("npm publish"))).toHaveLength(1);
  });

  it("publishes a new package at the last published version when the last tag is not published", async () => {
    const { code, stdout, npm, calls } = await bootstrap([], all, {
      EXPIRES: "0",
      TAG_STATUS: "404",
    });
    expect(code).toBe(0);
    expect(stdout).toContain("v0.1.0 is tagged but not published");
    expect(npm).toContain("npm pkg set version=0.0.9");
    expect(npm).not.toContain("npm pkg set version=0.1.0");
    const probed = calls.filter((c) => /%2f[ab]\//.test(c));
    expect(probed).toHaveLength(2);
    expect(probed.every((c) => c.includes("/0.0.9?"))).toBe(true);
  });

  it("stops when the registry does not say whether the last tag is published", async () => {
    const { code, stdout, npm } = await bootstrap([], all, { EXPIRES: "0", TAG_STATUS: "503" });
    expect(code).toBe(1);
    expect(stdout).toContain("The registry answered 503 for @blazetrails/trails@0.1.0.");
    expect(npm).toEqual([]);
  });

  it("builds before it asks for a login, and asks again once when the link expires", async () => {
    const { calls, stdout } = await bootstrap([], all, { EXPIRES: "1", LOGGED_OUT: "1" });
    expect(stdout).toContain("login 1 expired; asking again");
    expect(calls.filter((c) => c.startsWith("npm login"))).toHaveLength(2);
    expect(calls.indexOf("pnpm build")).toBeGreaterThan(-1);
    expect(calls.indexOf("pnpm build")).toBeLessThan(
      calls.findIndex((c) => c.startsWith("npm login")),
    );
  });

  it("says the login expired when the second link does too", async () => {
    const { code, stdout, npm } = await bootstrap([], all, { EXPIRES: "9", LOGGED_OUT: "1" });
    expect(code).not.toBe(0);
    expect(stdout).toMatch(/^::release-error npm login expired unapproved \(link issued /m);
    expect(npm.filter((c) => c.startsWith("npm publish"))).toEqual([]);
  });
});
