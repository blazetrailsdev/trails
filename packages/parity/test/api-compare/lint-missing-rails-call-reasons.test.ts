import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  lintBareConvergeable,
  lintClaimless,
  lintFileText,
  listSourceFiles,
  main,
  proseReceipts,
} from "../../lib/api-compare/lint-missing-rails-call-reasons.js";

describe("lintBareConvergeable", () => {
  it("rejects a CONVERGEABLE receipt that names no story", () => {
    const text = ["/**", " * @noRailsEquivalent CONVERGEABLE", " */", "function f() {}"].join("\n");
    expect(lintBareConvergeable("packages/x/src/a.ts", text)).toEqual([
      "bare CONVERGEABLE receipt: packages/x/src/a.ts:2 — a CONVERGEABLE receipt names " +
        "the story that converges it (the story IS the reason). Add the story id, or make " +
        "the claim PERMANENT where a TypeScript shortcoming earns it.",
    ]);
  });

  it("accepts a CONVERGEABLE receipt that names a story", () => {
    const text = ["/**", " * @noRailsEquivalent CONVERGEABLE some-story-id", " */"].join("\n");
    expect(lintBareConvergeable("a.ts", text)).toEqual([]);
  });

  it("accepts a PERMANENT receipt", () => {
    const text = ["/**", " * @noRailsEquivalent PERMANENT", " */"].join("\n");
    expect(lintBareConvergeable("a.ts", text)).toEqual([]);
  });

  it("rejects a bare CONVERGEABLE on a @missingRailsCall receipt too", () => {
    const text = ["/**", " * @missingRailsCall save! — CONVERGEABLE", " */"].join("\n");
    expect(lintBareConvergeable("a.ts", text)).toHaveLength(1);
  });

  it("rejects a tail that carries punctuation but no story id", () => {
    const text = ["/**", " * @noRailsEquivalent CONVERGEABLE.", " */"].join("\n");
    expect(lintBareConvergeable("a.ts", text)).toHaveLength(1);
  });

  it("ignores comments with no receipt tag", () => {
    expect(lintBareConvergeable("a.ts", "/** CONVERGEABLE */")).toEqual([]);
  });
});

it("lintClaimless names the line of every tag that claims neither shape", () => {
  const tag = (reason: string) => `/** @noRailsEquivalent ${reason} */ go() {}\n`;
  expect(lintClaimless("a.ts", tag("a seam") + tag("PERMANENT") + tag("a seam"))).toEqual([
    expect.stringContaining("a.ts:1. A receipt is `PERMANENT` alone"),
    expect.stringContaining("a.ts:3."),
  ]);
});

describe("proseReceipts", () => {
  it("counts the PERMANENT receipts with text after the token", () => {
    const tag = "@noRailsEquivalent PERMANENT";
    for (const bare of [`/** ${tag} */`, `/** ${tag}. */`, `/**\n * ${tag}\n * @internal\n */`])
      expect(proseReceipts(bare)).toBe(0);
    expect(proseReceipts(`/** ${tag} — Ruby core */\n/**\n * ${tag}\n *   (io.c:1)\n */`)).toBe(2);
  });
});

describe("lintFileText", () => {
  it("accepts a tag that carries a reason", () => {
    const text = [
      "/**",
      " * @missingRailsCall save! — validations are enforced by the caller.",
      " */",
      "function f() {}",
    ].join("\n");
    expect(lintFileText("a.ts", text)).toEqual([]);
  });

  it("accepts a reason that wraps onto continuation lines", () => {
    const text = [
      "/**",
      " * @missingRailsCall save! — the caller already ran the full",
      " *   validation chain, so re-running it here would double the",
      " *   callbacks.",
      " */",
    ].join("\n");
    expect(lintFileText("a.ts", text)).toEqual([]);
  });

  it("rejects a bare tag with a file:line and the parser's message shape", () => {
    const text = ["", "/**", " * @missingRailsCall save!", " */", "function f() {}"].join("\n");
    expect(lintFileText("packages/x/src/a.ts", text)).toEqual([
      "@missingRailsCall needs a reason: packages/x/src/a.ts:3 — state why the " +
        "Rails call `save!` is not made here.",
    ]);
  });

  it("rejects a whitespace-only reason", () => {
    const text = ["/**", " * @missingRailsCall save! —   ", " */"].join("\n");
    expect(lintFileText("a.ts", text)).toHaveLength(1);
  });

  it("reports every offending comment in a file, not just the first", () => {
    const text = [
      "/**",
      " * @missingRailsCall save!",
      " */",
      "function f() {}",
      "/**",
      " * @missingRailsCall touch",
      " */",
      "function g() {}",
    ].join("\n");
    expect(lintFileText("a.ts", text)).toHaveLength(2);
  });

  it("ignores files and comments without the tag", () => {
    expect(lintFileText("a.ts", "/** plain prose */\nfunction f() {}")).toEqual([]);
  });
});

describe("listSourceFiles", () => {
  let dir: string;

  beforeAll(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "api-reasons-"));
    const write = async (rel: string) => {
      const abs = path.join(dir, rel);
      await fs.mkdir(path.dirname(abs), { recursive: true });
      await fs.writeFile(abs, "");
    };
    await write(path.join("activerecord", "lib", "base.ts"));
    await write(path.join("activerecord", "lib", "relation", "query-methods.ts"));
    await write(path.join("activerecord", "lib", "base.test.ts"));
    await write(path.join("activerecord", "lib", "README.md"));
    await write(path.join("activerecord", "lib", "dist", "base.ts"));
    await write(path.join("activerecord", "lib", "node_modules", "dep", "index.ts"));
    await write(path.join("website", "dist", "base.ts"));
    await write(path.join("arel", "no-src-dir.ts"));
  });

  afterAll(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("collects nested .ts files under each package's src, tests included", async () => {
    expect((await listSourceFiles(dir)).map((f) => path.relative(dir, f))).toEqual([
      path.join("activerecord", "lib", "base.test.ts"),
      path.join("activerecord", "lib", "base.ts"),
      path.join("activerecord", "lib", "relation", "query-methods.ts"),
    ]);
  });

  it("returns nothing for a directory that does not exist", async () => {
    expect(await listSourceFiles(path.join(dir, "missing"))).toEqual([]);
  });
});

describe("main", () => {
  it("passes over the committed tree", async () => {
    expect(await main()).toBe(0);
  });
});
