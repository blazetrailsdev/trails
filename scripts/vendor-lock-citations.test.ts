import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { VENDOR_DIR, vendoredRoot } from "../vendor/sources.js";
import { lockCitationCount, unresolvedLockCitations } from "./vendor-lock-citations.js";

const LOCK = [
  "GEM",
  "  specs:",
  "    rack (3.2.8)",
  "    rake (13.3.0)",
  "      rack (>= 3)",
  "",
].join("\n");

describe("Gemfile.lock citations", () => {
  // Runs in rails-comparison, the job that fetches vendor/rails.
  it("every citation in vendor/sources.ts names the line that resolves its gem", async () => {
    const text = await readFile(join(VENDOR_DIR, "sources.ts"), "utf8");
    const lock = await readFile(join(vendoredRoot("rails"), "Gemfile.lock"), "utf8");
    expect(lockCitationCount(text)).toBeGreaterThanOrEqual(13);
    const found = unresolvedLockCitations("vendor/sources.ts", text, lock);
    expect(found, found.join("\n")).toEqual([]);
  });

  it("passes a citation whose line resolves the gem at the cited version", () => {
    const text = "      // Gemfile.lock:4 resolves rake (13.3.0), which\n";
    expect(lockCitationCount(text)).toBe(1);
    expect(unresolvedLockCitations("vendor/sources.ts", text, LOCK)).toEqual([]);
  });

  it("flags a moved line", () => {
    const text = "\n      // Gemfile.lock:3 resolves rake (13.3.0)\n";
    expect(unresolvedLockCitations("vendor/sources.ts", text, LOCK)).toEqual([
      'vendor/sources.ts:2 cites Gemfile.lock:3 for rake (13.3.0); Gemfile.lock:4 is "rake (13.3.0)"',
    ]);
  });

  it("flags a changed version", () => {
    const text = "// Gemfile.lock:4 resolves rake (13.2.1)\n";
    expect(unresolvedLockCitations("vendor/sources.ts", text, LOCK)).toEqual([
      'vendor/sources.ts:1 cites Gemfile.lock:4 for rake (13.2.1); Gemfile.lock:4 is "rake (13.3.0)"',
    ]);
  });

  it("flags a requirement line cited as the resolution, and a gem the lock does not resolve", () => {
    const text =
      "// Gemfile.lock:5 resolves rack (3.2.8)\n// Gemfile.lock:4 resolves\n// rackup (2.2.1)\n";
    expect(lockCitationCount(text)).toBe(2);
    expect(unresolvedLockCitations("vendor/sources.ts", text, LOCK)).toEqual([
      'vendor/sources.ts:1 cites Gemfile.lock:5 for rack (3.2.8); Gemfile.lock:3 is "rack (3.2.8)"',
      "vendor/sources.ts:2 cites Gemfile.lock:4 for rackup (2.2.1), and the lock resolves no rackup",
    ]);
  });
});
