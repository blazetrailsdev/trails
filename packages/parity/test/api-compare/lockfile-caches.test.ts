import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ROOT_DIR } from "../../lib/root.js";
import { CACHE_VERSION } from "../../lib/shared-cache.js";

const LOCKFILE = path.join(ROOT_DIR, "pnpm-lock.yaml");

describe("the class-paths and constant-seat caches and the lockfile", () => {
  let cache: string;
  let lockfile: string;

  beforeEach(async () => {
    cache = await fs.mkdtemp(path.join(os.tmpdir(), "lockfile-caches-"));
    lockfile = await fs.readFile(LOCKFILE, "utf8");
    vi.stubEnv("PARITY_CACHE_DIR", cache);
    vi.stubEnv("API_COMPARE_FORCE", "");
    vi.doMock("fs/promises", async (importOriginal) => {
      const actual = await importOriginal<typeof fs>();
      const readFile = (file: string, options: BufferEncoding | null = null) =>
        file === LOCKFILE
          ? Promise.resolve(options ? lockfile : Buffer.from(lockfile))
          : actual.readFile(file, options);
      return { ...actual, readFile };
    });
  });

  afterEach(async () => {
    vi.doUnmock("fs/promises");
    vi.unstubAllEnvs();
    vi.resetModules();
    await fs.rm(cache, { recursive: true, force: true });
  });

  function editImporter(dir: string): void {
    const heading = `\n  ${dir}:\n`;
    expect(lockfile.split(heading).length).toBeGreaterThan(1);
    lockfile = lockfile.replaceAll(heading, `${heading}    edited: true\n`);
  }

  function editSection(name: string): void {
    const heading = `\n${name}:\n`;
    expect(lockfile.split(heading).length).toBeGreaterThan(1);
    lockfile = lockfile.replaceAll(heading, `${heading}\n  edited@1.0.0: {}\n`);
  }

  describe("a node run", () => {
    async function run(): Promise<string> {
      vi.resetModules();
      const { runNode } = await import("../../lib/api-compare/class-paths.js");
      const cwd = path.join(ROOT_DIR, "packages/globalid");
      return (await runNode(["-e", "console.log(process.hrtime.bigint())"], { cwd })).stdout;
    }

    it("is replayed after an importer outside its closure changed", async () => {
      const first = await run();
      expect(await run()).toBe(first);
      editImporter("packages/website");
      expect(await run()).toBe(first);
    });

    it.each(["packages/globalid", "packages/activesupport", "."])(
      "runs again after the importer %s changed",
      async (dir) => {
        const first = await run();
        editImporter(dir);
        expect(await run()).not.toBe(first);
      },
    );

    it.each(["packages", "snapshots"])("runs again after %s: changed", async (section) => {
      const first = await run();
      editSection(section);
      expect(await run()).not.toBe(first);
    });
  });

  describe("a package's constant seats", () => {
    async function walk(): Promise<Map<string, string>> {
      vi.resetModules();
      const { walkConstants } = await import("../../lib/api-compare/constant-table.js");
      return walkConstants("globalid");
    }

    async function markEntry(): Promise<void> {
      await walk();
      const dir = path.join(cache, `v${CACHE_VERSION}`, "constant-seats");
      const [entry] = await fs.readdir(dir);
      const file = path.join(dir, entry);
      const body = await fs.readFile(file, "utf8");
      await fs.writeFile(file, body.replace('"BaseLocator"', '"Replayed"'));
    }

    const served = async () => (await walk()).has("locator.ts::Replayed");

    it.each(["packages/website", "packages/globalid"])(
      "are served after the importer %s changed",
      async (dir) => {
        await markEntry();
        editImporter(dir);
        expect(await served()).toBe(true);
      },
    );

    it.each(["packages/parity", "."])(
      "are parsed again after the importer %s changed, which can move typescript-5",
      async (dir) => {
        await markEntry();
        editImporter(dir);
        expect(await served()).toBe(false);
      },
    );

    it.each(["packages", "snapshots"])("are parsed again after %s: changed", async (section) => {
      await markEntry();
      editSection(section);
      expect(await served()).toBe(false);
    });
  });
});
