import { spawn } from "node:child_process";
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
});
