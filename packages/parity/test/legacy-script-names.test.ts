import { describe, expect, it, vi } from "vitest";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { fileURLToPath } from "url";
import {
  ALLOWED_PATHS,
  LEGACY_SCRIPT_NAMES,
  SKIPPED_DIRS,
  findLegacyScriptNames,
  isAliasDefinition,
  scanText,
} from "../lib/legacy-script-names.js";

vi.mock("fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("fs/promises")>();
  return { ...actual, readdir: vi.fn(actual.readdir) };
});

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

// Assembled the same way the token list is, so this file is not itself a hit.
const spell = (...parts: string[]): string => parts.join(":");

describe("legacy compare-script name gate", () => {
  it("flags a retired spelling in a comment", () => {
    const token = spell("api", "compare");
    const hits = scanText(`// run \`pnpm ${token}\` first\n`);
    expect(hits).toEqual([{ line: 1, token, text: `// run \`pnpm ${token}\` first` }]);
  });

  it("flags each of the retired spellings", () => {
    for (const token of LEGACY_SCRIPT_NAMES) {
      expect(scanText(`pnpm ${token}`).map((h) => h.token)).toContain(token);
    }
  });

  it("passes the parity:-prefixed forms, whose tails are the legacy names", () => {
    const current = [
      spell("parity", "api", "compare"),
      spell("parity", "api", "calls"),
      spell("parity", "api", "calls", "report"),
      spell("parity", "test", "compare"),
      spell("parity", "schema", "compare"),
      spell("parity", "fixtures", "compare"),
    ];
    expect(scanText(current.join("\n"))).toEqual([]);
  });

  it("passes the compare directory names, which carry no colon", () => {
    expect(
      scanText(
        "packages/parity/lib/api-compare/compare.ts packages/parity/lib/test-compare/compare.ts",
      ),
    ).toEqual([]);
  });

  it("passes an alias definition line in the root package.json only", () => {
    const line = `    "${spell("api", "extra")}": "pnpm ${spell("parity", "api", "extra")}",`;
    expect(isAliasDefinition("package.json", line)).toBe(true);
    expect(isAliasDefinition("packages/date/package.json", line)).toBe(false);
    expect(isAliasDefinition("package.json", `// see pnpm ${spell("api", "extra")}`)).toBe(false);
  });

  it("skips the sibling tasks repo and every symlink, so CI sees this population", async () => {
    // `tasks/` is a symlink in a worktree and a real directory on the runner.
    // Leaving that to chance is what let 3813 story-body references pass here
    // and fail in CI.
    expect(SKIPPED_DIRS).toContain("tasks");

    const root = await fs.mkdtemp(path.join(os.tmpdir(), "trails-legacy-names-"));
    try {
      // A REAL tasks/ directory, which is what the runner has.
      await fs.mkdir(path.join(root, "tasks"));
      await fs.writeFile(path.join(root, "tasks", "story.md"), `pnpm ${spell("api", "compare")}\n`);
      // A symlinked one, which is what a worktree has.
      const outside = await fs.mkdtemp(path.join(os.tmpdir(), "trails-legacy-names-out-"));
      await fs.writeFile(path.join(outside, "note.md"), `pnpm ${spell("api", "compare")}\n`);
      await fs.symlink(outside, path.join(root, "linked"));

      expect(await findLegacyScriptNames(root)).toEqual([]);
      // ...and the same text IS a hit when it is genuinely in the population.
      expect((await findLegacyScriptNames(outside)).map((h) => h.file)).toEqual(["note.md"]);
      await fs.rm(outside, { recursive: true, force: true });
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("skips write-json-manifest's staging files, and a file or directory deleted mid-scan", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "trails-legacy-names-"));
    try {
      const text = `"${spell("api", "compare")}"\n`;
      await fs.writeFile(
        path.join(root, "manifest.json.0b9f6f0e-5d0c-4f0e-9a55-3c1b7c2f4d11.1.tmp.json"),
        text,
      );
      expect(await findLegacyScriptNames(root)).toEqual([]);

      const gone = path.join(root, "manifest.json");
      const goneDir = path.join(root, "views");
      await fs.writeFile(gone, text);
      await fs.writeFile(path.join(root, "kept.md"), text);
      await fs.mkdir(goneDir);
      await fs.writeFile(path.join(goneDir, "banner.html.ts"), text);
      expect((await findLegacyScriptNames(root)).map((h) => h.file)).toEqual([
        "kept.md",
        "manifest.json",
        "views/banner.html.ts",
      ]);

      const { readdir } = await vi.importActual<typeof fs>("fs/promises");
      vi.mocked(fs.readdir).mockImplementationOnce(async (...args: Parameters<typeof readdir>) => {
        const entries = await readdir(...args);
        await fs.rm(gone);
        await fs.rm(goneDir, { recursive: true });
        return entries;
      });
      expect((await findLegacyScriptNames(root)).map((h) => h.file)).toEqual(["kept.md"]);
      await expect(findLegacyScriptNames(goneDir)).rejects.toThrow(/ENOENT/);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("allowlists exactly the two intentional mentions", () => {
    expect([...ALLOWED_PATHS.keys()]).toEqual(["CLAUDE.md", "packages/parity/README.md"]);
  });

  it("finds no reintroduced spelling in the tree", async () => {
    const hits = await findLegacyScriptNames(ROOT_DIR);
    expect(hits.map((h) => `${h.file}:${h.line} ${h.token}`)).toEqual([]);
  }, 60_000);
});
