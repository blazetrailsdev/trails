import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bundleLoaded } from "./measure.js";

describe("bundleLoaded", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(import.meta.dirname, ".measure-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  async function loaded(files: Record<string, string>): Promise<string> {
    for (const [name, source] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(dir, name)), { recursive: true });
      await writeFile(path.join(dir, name), source);
    }
    const chunks = await bundleLoaded('import "./entry.js";', dir);
    return chunks.map((chunk) => new TextDecoder().decode(chunk)).join("\n");
  }

  it("counts a static import and leaves out an import() inside a function", async () => {
    const code = await loaded({
      "entry.js": 'import "./eager.js"; globalThis.load = () => import("./lazy.js");',
      "eager.js": 'console.log("EAGER");',
      "lazy.js": 'console.log("LAZY");',
    });
    expect(code).toContain("EAGER");
    expect(code).not.toContain("LAZY");
  });

  it("counts a top-level await import() and what it statically imports", async () => {
    const code = await loaded({
      "entry.js": 'try { await import("./gem.js"); } catch (e) { throw e; }',
      "gem.js": 'import "./dep.js"; console.log("GEM");',
      "dep.js": 'console.log("DEP");',
    });
    expect(code).toContain("GEM");
    expect(code).toContain("DEP");
  });

  it("fails on a driver that loads, and not on one behind a function", async () => {
    const driver = { "node_modules/pg/index.js": 'console.log("PG");' };
    await loaded({ ...driver, "entry.js": 'globalThis.load = () => import("pg");' });
    await expect(loaded({ "entry.js": 'import "pg";' })).rejects.toThrow('the "pg" driver');
  });
});
