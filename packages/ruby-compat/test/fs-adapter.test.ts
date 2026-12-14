import { describe, test, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { getFs, getPath, type FsAdapter } from "../lib/fs-adapter.js";

const fsAdapterPath = fileURLToPath(new URL("../lib/fs-adapter.ts", import.meta.url));

describe("fs-adapter auto-registration", () => {
  test("sync getFs resolves the node adapter under pure ESM", () => {
    const script = `
      if (typeof require !== "undefined") { console.error("not pure ESM"); process.exit(2); }
      const { getFs, getPath } = await import(${JSON.stringify(fsAdapterPath)});
      console.log(typeof getFs().readFileSync, typeof getPath().join);
    `;
    const out = execFileSync(process.execPath, ["--input-type=module", "--eval", script], {
      encoding: "utf-8",
    });
    expect(out.trim()).toBe("function function");
  });
});

describe("statSync under workerd", () => {
  test("answers 01777 for /tmp and leaves any other directory's mode", () => {
    const dir = mkdtempSync(join(tmpdir(), "trails-workerd-"));
    chmodSync(dir, 0o666);
    const script = `
      import fs from "node:fs";
      import { syncBuiltinESMExports } from "node:module";
      const { statSync } = fs;
      fs.statSync = (p) => Object.assign(statSync(p), { mode: 0o40666 });
      syncBuiltinESMExports();
      const { getFs } = await import(${JSON.stringify(fsAdapterPath)});
      const modes = ["/tmp", ${JSON.stringify(dir)}].map((p) => (getFs().statSync(p).mode & 0o7777).toString(8));
      console.log(modes.join());
    `;
    const run = (userAgent: string) =>
      execFileSync(
        process.execPath,
        [
          "--input-type=module",
          "--eval",
          `Object.defineProperty(globalThis, "navigator", { value: { userAgent: "${userAgent}" } });${script}`,
        ],
        { encoding: "utf-8" },
      ).trim();
    try {
      expect(run("Cloudflare-Workers")).toBe("1777,666");
      expect(run("Node.js/26")).toBe("666,666");
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});

describe("FsAdapter#readFile", () => {
  test("is callable without a guard, and reads the file", async () => {
    const fs = getFs();
    const source = await fs.readFile(fsAdapterPath, "utf8");
    expect(source).toContain("export interface FsAdapter");
  });

  test("returns bytes when no encoding is given", async () => {
    const fs = getFs();
    const bytes = await fs.readFile(fsAdapterPath);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.toString("utf8")).toContain("export interface FsAdapter");
  });

  test("rejects for a path that does not exist", async () => {
    const fs = getFs();
    await expect(fs.readFile(`${fsAdapterPath}.missing`, "utf8")).rejects.toThrow(/ENOENT/);
  });
});

describe("FsAdapter#appendFile", () => {
  test("creates the file, then appends to it", async () => {
    const fs = getFs();
    const dir = fs.mkdtempSync!(getPath().join(tmpdir(), "trails-append-"));
    const path = getPath().join(dir, "a.log");
    await fs.appendFile(path, "one\n");
    await fs.appendFile(path, "two\n");
    expect(await fs.readFile(path, "utf-8")).toBe("one\ntwo\n");
    await fs.rm!(dir, { recursive: true });
  });
});

describe("FsAdapter#rm", () => {
  test("removes a tree", async () => {
    const fs = getFs();
    const path = getPath();
    const dir = await fs.mkdtemp!(path.join(tmpdir(), "fs-adapter-rm-"));
    await fs.mkdir!(path.join(dir, "a", "b"), { recursive: true });
    await fs.writeFile!(path.join(dir, "a", "b", "file.txt"), "x");
    await fs.rm!(dir, { recursive: true, force: true });
    expect(await fs.exists(dir)).toBe(false);
  });

  test("force ignores a path that does not exist", async () => {
    const fs = getFs();
    const missing = getPath().join(tmpdir(), "fs-adapter-rm-missing");
    await expect(fs.rm!(missing, { recursive: true, force: true })).resolves.toBeUndefined();
    await expect(fs.rm!(missing)).rejects.toThrow(/ENOENT/);
  });
});

describe("the node adapter", () => {
  const contract: Record<keyof FsAdapter, true> = {
    readFileSync: true,
    writeFileSync: true,
    existsSync: true,
    mkdirSync: true,
    appendFileSync: true,
    unlinkSync: true,
    readdirSync: true,
    rmSync: true,
    rmdirSync: true,
    renameSync: true,
    flockSync: true,
    flock: true,
    statSync: true,
    fstatSync: true,
    lstatSync: true,
    chmodSync: true,
    utimesSync: true,
    chownSync: true,
    lchmodSync: true,
    lchownSync: true,
    readlinkSync: true,
    symlinkSync: true,
    realpathSync: true,
    accessSync: true,
    constants: true,
    openSync: true,
    openAsync: true,
    readSync: true,
    readAsync: true,
    writeSync: true,
    writeAsync: true,
    accessAsync: true,
    closeSync: true,
    copyFileSync: true,
    cwd: true,
    exists: true,
    stat: true,
    openHandle: true,
    lstat: true,
    mkdtempSync: true,
    readFile: true,
    appendFile: true,
    writeFile: true,
    unlink: true,
    rm: true,
    rename: true,
    mkdtemp: true,
    realpath: true,
    rmdir: true,
    readdir: true,
    mkdir: true,
    symlink: true,
    link: true,
    chmod: true,
    chown: true,
    lchown: true,
    utimes: true,
    readlink: true,
  };

  test("carries only the verbs FsAdapter declares", () => {
    const extra = Object.keys(getFs()).filter((key) => !(key in contract));
    expect(extra).toEqual([]);
  });

  test("exposes no callback-style node:fs function", () => {
    const fs = getFs() as unknown as Record<string, unknown>;
    for (const verb of ["copyFile", "access", "open", "cp"]) {
      expect(fs[verb]).toBeUndefined();
    }
  });
});
