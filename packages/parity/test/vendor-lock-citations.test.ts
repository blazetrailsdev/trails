import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { SOURCES } from "../../../vendor/sources.js";
import { VENDOR_DIR, vendoredRoot } from "../lib/vendored.js";
import { activeVersion } from "../lib/vendored-sources.js";
import { lockCitationCount, unresolvedLockCitations } from "../lib/vendor-lock-citations.js";

const RAILS_LOCK = `vendor/rails/${activeVersion(SOURCES.find((s) => s.name === "rails")!)}/Gemfile.lock`;

const LOCK = [
  "GEM",
  "  specs:",
  "    rack (3.2.8)",
  "    rake (13.3.0)",
  "      rack (>= 3)",
  "    thor (1.3.2)",
  "      rack (>= 3)",
  "",
].join("\n");

describe("Gemfile.lock citations", () => {
  it("every citation in vendor/sources.ts names the line that resolves its gem", async () => {
    const lock = await readFile(join(vendoredRoot("rails"), "Gemfile.lock"), "utf8");
    let count = 0;
    const found: string[] = [];
    for (const file of ["sources.ts", "sources.test.ts", "README.md"]) {
      const text = await readFile(join(VENDOR_DIR, file), "utf8");
      count += lockCitationCount(text);
      found.push(...unresolvedLockCitations(`vendor/${file}`, text, lock));
    }
    expect(count).toBeGreaterThanOrEqual(22);
    expect(found, found.join("\n")).toEqual([]);
  });

  it("passes a citation whose line resolves the gem at the cited version", () => {
    const text = `      // ${RAILS_LOCK}:4 resolves rake (13.3.0), which\n`;
    expect(lockCitationCount(text)).toBe(1);
    expect(unresolvedLockCitations("vendor/sources.ts", text, LOCK)).toEqual([]);
  });

  it("flags a moved line", () => {
    const text = `\n      // ${RAILS_LOCK}:3 resolves rake (13.3.0)\n`;
    expect(unresolvedLockCitations("vendor/sources.ts", text, LOCK)).toEqual([
      'vendor/sources.ts:2 cites Gemfile.lock:3 for rake (13.3.0); Gemfile.lock:4 is "rake (13.3.0)"',
    ]);
  });

  it("flags a changed version", () => {
    const text = `// ${RAILS_LOCK}:4 resolves rake (13.2.1)\n`;
    expect(unresolvedLockCitations("vendor/sources.ts", text, LOCK)).toEqual([
      'vendor/sources.ts:1 cites Gemfile.lock:4 for rake (13.2.1); Gemfile.lock:4 is "rake (13.3.0)"',
    ]);
  });

  it("reads no citation of another lock file", () => {
    const text =
      "// packages/parity/lib/pipeline/schema/ruby/Gemfile.lock:3 resolves rake (13.3.0)\n";
    expect(lockCitationCount(text)).toBe(0);
    expect(unresolvedLockCitations("vendor/sources.ts", text, LOCK)).toEqual([]);
  });

  it("flags a requirement line cited as the resolution, and a gem the lock does not resolve", () => {
    const text = `// ${RAILS_LOCK}:5 resolves rack (3.2.8)\n// ${RAILS_LOCK}:4 resolves\n// rackup (2.2.1)\n`;
    expect(lockCitationCount(text)).toBe(2);
    expect(unresolvedLockCitations("vendor/sources.ts", text, LOCK)).toEqual([
      'vendor/sources.ts:1 cites Gemfile.lock:5 for rack (3.2.8); Gemfile.lock:3 is "rack (3.2.8)"',
      "vendor/sources.ts:2 cites Gemfile.lock:4 for rackup (2.2.1), and the lock resolves no rackup",
    ]);
  });

  it("flags a stale requirement line", () => {
    const text = `// ${RAILS_LOCK}:5 requires rack (>= 3) under rake\n// ${RAILS_LOCK}:4 requires\n// rack (>=\n// 3) under rake\n`;
    expect(lockCitationCount(text)).toBe(2);
    expect(unresolvedLockCitations("vendor/sources.ts", text, LOCK)).toEqual([
      'vendor/sources.ts:2 cites Gemfile.lock:4 for rack (>= 3); Gemfile.lock:5 is "rack (>= 3)"',
    ]);
  });

  it("flags a stale citation in a Markdown file", () => {
    const text = `resolved by\n\`${RAILS_LOCK}:3\` resolves rake (13.3.0) — and\n`;
    expect(lockCitationCount(text)).toBe(1);
    expect(unresolvedLockCitations("vendor/README.md", text, LOCK)).toEqual([
      'vendor/README.md:2 cites Gemfile.lock:3 for rake (13.3.0); Gemfile.lock:4 is "rake (13.3.0)"',
    ]);
  });

  it("flags a requirement cited under the wrong gem, or under none", () => {
    const text = `// ${RAILS_LOCK}:5 requires rack (>= 3) under rack\n// ${RAILS_LOCK}:6 requires rack (>= 3)\n`;
    expect(lockCitationCount(text)).toBe(2);
    expect(unresolvedLockCitations("vendor/sources.ts", text, LOCK)).toEqual([
      'vendor/sources.ts:1 cites Gemfile.lock:5 for rack (>= 3) under rack; it sits under "rake (13.3.0)"',
      "vendor/sources.ts:2 cites a requirement of rack (>= 3) under no gem",
    ]);
  });

  it("points a stale requirement at the line under its parent, not another gem's", () => {
    const text = `// ${RAILS_LOCK}:4 requires rack (>= 3) under thor\n`;
    expect(unresolvedLockCitations("vendor/sources.ts", text, LOCK)).toEqual([
      'vendor/sources.ts:1 cites Gemfile.lock:4 for rack (>= 3); Gemfile.lock:7 is "rack (>= 3)"',
    ]);
  });

  it("flags a resolution cited under a gem", () => {
    const text = `// ${RAILS_LOCK}:4 resolves rake (13.3.0) under rack\n`;
    expect(unresolvedLockCitations("vendor/sources.ts", text, LOCK)).toEqual([
      "vendor/sources.ts:1 cites a resolution of rake under rack; only a requirement sits under a gem",
    ]);
  });
});
