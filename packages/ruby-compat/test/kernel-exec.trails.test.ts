import { spawn } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const adapter = new URL("../lib/process-adapter.ts", import.meta.url).pathname;

describe("Kernel#exec", () => {
  it("replaces the calling process, keeping its pid, as execve(2) does", async () => {
    const script = `import { exec } from ${JSON.stringify(adapter)};\nexec("/bin/sh", "-c", "echo $$");\n`;
    const child = spawn(process.execPath, [
      "--import",
      "tsx",
      "--no-warnings",
      "--input-type=module",
      "-e",
      script,
    ]);
    let out = "";
    child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
    await new Promise((resolve) => child.on("exit", resolve));
    expect(Number(out.trim())).toBe(child.pid);
  });

  it("runs a file execve(2) rejects with ENOEXEC through /bin/sh, as try_with_sh does", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "exec-")), "no-shebang");
    writeFileSync(file, "echo $$\n");
    chmodSync(file, 0o755);
    const script = `import { exec } from ${JSON.stringify(adapter)};\nexec(${JSON.stringify(file)});\n`;
    const child = spawn(process.execPath, [
      "--import",
      "tsx",
      "--no-warnings",
      "--input-type=module",
      "-e",
      script,
    ]);
    let out = "";
    child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
    await new Promise((resolve) => child.on("exit", resolve));
    expect(Number(out.trim())).toBe(child.pid);
  });
});
