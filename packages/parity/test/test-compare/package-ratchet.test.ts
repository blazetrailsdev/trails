import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { check, main, unreceiptedSkips } from "../../lib/test-compare/package-ratchet.js";
import { outputDir } from "../../lib/output-dir.js";

const open = (id: string) => id === "open-story";
const lines = (text: string) => unreceiptedSkips(text, open).map((s) => s.line);

describe("unreceiptedSkips", () => {
  it("reports a skip with no receipt above it", () => {
    expect(lines(`describe("A", () => {\n  it.skip("a", () => {});\n});`)).toEqual([2]);
  });

  it("accepts PERMANENT-SKIP, and BLOCKED naming an open story", () => {
    const text = [
      `// PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose"`,
      `it.skip("a", () => {});`,
      ``,
      `function f() {}`,
      `// BLOCKED: open-story`,
      `test.skip("b", () => {});`,
    ].join("\n");
    expect(lines(text)).toEqual([]);
  });

  it("rejects BLOCKED naming no story, or one that is not open", () => {
    const text = [
      `// BLOCKED: waiting`,
      `it.skip("a", () => {});`,
      `function f() {}`,
      `// BLOCKED:`,
      `it.skip("b", () => {});`,
    ].join("\n");
    expect(unreceiptedSkips(text, open)).toEqual([
      { line: 2, blocked: "waiting" },
      { line: 5, blocked: "" },
    ]);
  });

  it("accepts a run of one-line skips under one receipt", () => {
    const text = [`// BLOCKED: open-story`, `it.skip("a", () => {});`, `it.skip("b", () => {});`];
    expect(lines(text.join("\n"))).toEqual([]);
  });

  it("reads every pending form the extractor counts, wrapped or not", () => {
    const text = [
      `function f() {}`,
      `it.todo("a");`,
      `function g() {}`,
      `it.skip.each([1])("b %s", () => {});`,
      `function h() {}`,
      `describe.skip.each([1])("c %s", () => {});`,
      `function i() {}`,
      `xit("d", () => {});`,
      `function j() {}`,
      `describe.skip(`,
      `  "e",`,
      `  () => {},`,
      `);`,
      `it.skip = (name) => {`,
      `  test.skip(name, () => {});`,
      `};`,
    ].join("\n");
    expect(lines(text)).toEqual([2, 4, 6, 8, 10]);
  });
});

describe("check", () => {
  let root: string;

  async function write(file: string, value: unknown): Promise<void> {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, typeof value === "string" ? value : JSON.stringify(value));
  }

  async function fixture({
    missing = 3,
    apiMissing = 1,
    wrongDescribe = 0,
    misplaced = 0,
    testFile = `it("a", () => {});\n`,
  } = {}): Promise<void> {
    await write(path.join(root, "packages/pkg/parity/parity-ratchet.json"), {
      testMissing: 3,
      apiMissing: 1,
    });
    await write(path.join(outputDir("test-compare", root), "convention-comparison.json"), {
      results: [{ package: "pkg", files: [{ missing, wrongDescribe, misplaced }] }],
    });
    await write(path.join(outputDir("api-compare", root), "api-comparison.json"), {
      results: [{ package: "pkg", missing: apiMissing }],
    });
    await write(path.join(root, "packages/pkg/test/a.test.ts"), testFile);
    await write(
      path.join(root, "tasks/rfcs/0001-x/stories/open-story.md"),
      "---\nstatus: ready\n---\n",
    );
    await write(
      path.join(root, "tasks/rfcs/0001-x/stories/done-story.md"),
      "---\nstatus: done\n---\n",
    );
  }

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "package-ratchet-"));
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it("passes at the baseline", async () => {
    await fixture();
    expect(await check("pkg", root)).toEqual([]);
    expect(await main(["--package", "pkg"], root)).toBe(0);
  });

  it("fails when Miss rises", async () => {
    await fixture({ missing: 4, apiMissing: 2 });
    expect(await check("pkg", root)).toEqual([
      "pkg: testMissing rose to 4 (baseline 3).",
      "pkg: apiMissing rose to 2 (baseline 1).",
    ]);
    expect(await main(["--package", "pkg"], root)).toBe(1);
  });

  it("fails when Miss falls, naming the new baseline", async () => {
    await fixture({ missing: 2 });
    expect(await check("pkg", root)).toEqual([
      "pkg: testMissing fell to 2: lower `testMissing` in packages/pkg/parity/parity-ratchet.json from 3 to 2.",
    ]);
  });

  it("fails on Desc or Move", async () => {
    await fixture({ wrongDescribe: 1, misplaced: 2 });
    expect(await check("pkg", root)).toEqual([
      "pkg: 1 test(s) under the wrong describe and 2 in the wrong file; `pnpm parity:test --package pkg --missing` names each.",
    ]);
  });

  it("fails on an unreceipted skip and on a BLOCKED naming a done story", async () => {
    await fixture({
      testFile: `it.skip("a", () => {});\nfunction f() {}\n// BLOCKED: done-story\nit.skip("b", () => {});\n`,
    });
    expect(await check("pkg", root)).toEqual([
      "packages/pkg/test/a.test.ts:1: skip with no `PERMANENT-SKIP:` or `BLOCKED: <story-id>` line above it",
      "packages/pkg/test/a.test.ts:4: `BLOCKED: done-story` names no open story (it is done)",
    ]);
  });
});
