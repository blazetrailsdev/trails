import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

if (process.platform === "linux") {
  const dir = fileURLToPath(new URL(`../dist/ext/${process.arch}-linux/`, import.meta.url));
  const source = fileURLToPath(new URL("./fork.c", import.meta.url));
  mkdirSync(dir, { recursive: true });
  const cc = process.env.CC ?? "cc";
  const args = ["-O2", "-s", "-Wall", "-shared", "-fPIC", "-o", `${dir}fork.so`, source];
  const { error, status } = spawnSync(cc, args, { stdio: "inherit" });
  if (error)
    console.warn(`ruby-compat: no C compiler (${error.message}), Process.fork is unavailable`);
  else process.exitCode = status;
}
