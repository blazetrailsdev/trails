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

  it("raises ENOENT for a bare name whose only PATH match is not executable, as dln_find_exe_r skips it", async () => {
    const dir = mkdtempSync(join(tmpdir(), "exec-"));
    writeFileSync(join(dir, "noexec"), "echo hi\n");
    chmodSync(join(dir, "noexec"), 0o644);
    const script = `import { exec } from ${JSON.stringify(adapter)};\ntry { exec("noexec"); } catch (e) { console.log(e.constructor.name); }\n`;
    const child = spawn(
      process.execPath,
      ["--import", "tsx", "--no-warnings", "--input-type=module", "-e", script],
      { env: { ...process.env, PATH: dir } },
    );
    let out = "";
    child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
    await new Promise((resolve) => child.on("exit", resolve));
    expect(out.trim()).toBe("ENOENT");
  });

  it("rbExecArgv drops the flags that carry the entry script", async () => {
    const script = `import { rbExecArgv } from ${JSON.stringify(adapter)};\nconsole.log(JSON.stringify(rbExecArgv()));\n`;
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
    expect(JSON.parse(out)).toEqual(["--import", "tsx", "--no-warnings"]);
  });

  it("rbExecArgv drops a combined -pe and its script", async () => {
    const script = `import(${JSON.stringify(adapter)}).then((m) => console.log("argv=" + JSON.stringify(m.rbExecArgv())))`;
    const child = spawn(process.execPath, ["--import", "tsx", "--no-warnings", "-pe", script]);
    let out = "";
    child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
    await new Promise((resolve) => child.on("exit", resolve));
    expect(JSON.parse(out.split("argv=")[1].split("\n")[0])).toEqual([
      "--import",
      "tsx",
      "--no-warnings",
    ]);
  });
});
