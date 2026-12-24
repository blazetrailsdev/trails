import { describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const SCRIPT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "release/recheck-release-prs.sh",
);
const run = promisify(execFile);

const GH = `#!/bin/bash
case "$*" in
  *pulls*) [ -z "$LIST_FAILS" ] || exit 1; printf '%s' "$PRS" ;;
  *"compare/main...ahead"*) echo base ;;
  *compare*) echo behind ;;
  *"ref=ahead"*) echo '{"version":"2.0.0"}' ;;
  *"ref=behind"*) echo '{"version":"0.9.0"}' ;;
  *) echo '{"version":"1.0.0"}' ;;
esac
`;
const NODE = `#!/bin/bash
echo "$PR_NUMBER $HEAD_SHA" >> "$RERUNS"
exit "\${RERUN_CODE:-0}"
`;

async function recheck(env: Record<string, string>) {
  const dir = await mkdtemp(path.join(tmpdir(), "release-recheck-"));
  try {
    await mkdir(path.join(dir, "bin"));
    for (const [name, text] of Object.entries({ gh: GH, node: NODE })) {
      await writeFile(path.join(dir, "bin", name), text);
      await chmod(path.join(dir, "bin", name), 0o755);
    }
    const reruns = path.join(dir, "reruns");
    await writeFile(reruns, "");
    const code = await run("bash", [SCRIPT], {
      env: {
        ...process.env,
        PATH: `${path.join(dir, "bin")}:${process.env.PATH}`,
        REPO: "o/r",
        RERUNS: reruns,
        LIST_FAILS: "",
        PRS: "",
        ...env,
      },
    }).then(
      () => 0,
      (error: { code: number }) => error.code,
    );
    return { code, reruns: await readFile(reruns, "utf8") };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe("recheck-release-prs.sh", () => {
  it("re-runs a PR that moves the version, and no other", async () => {
    expect(await recheck({ PRS: "1 ahead\n2 behind\n3 same\n" })).toEqual({
      code: 0,
      reruns: "1 ahead\n",
    });
  });

  it("does nothing when no PR is open", async () => {
    expect(await recheck({})).toEqual({ code: 0, reruns: "" });
  });

  it("fails when the PRs cannot be listed", async () => {
    expect(await recheck({ LIST_FAILS: "1" })).toEqual({ code: 1, reruns: "" });
  });

  it("fails when a re-run does", async () => {
    expect(await recheck({ PRS: "1 ahead\n", RERUN_CODE: "1" })).toMatchObject({ code: 1 });
  });
});
