import * as path from "path";
import { RuleTester } from "eslint";
import { describe, expect, it } from "vitest";
import { setManifestDir } from "./manifest-dir.mjs";
import rule, { enrolledLib, enrolledPackages } from "./no-bare-ruby-compat-import.mjs";

const ROOT = path.resolve(import.meta.dirname, "../../..");
setManifestDir(import.meta.dirname, ROOT);
setManifestDir("/one-gem/parity/eslint", "/one-gem");
const ENROLLED = enrolledPackages(import.meta.filename);

const LIB = "packages/activerecord/lib/relation.ts";
const UNENROLLED = "packages/unenrolled/lib/message.ts";

const tester = new RuleTester({
  languageOptions: {
    parser: (await import("typescript-eslint")).parser,
    ecmaVersion: 2022,
    sourceType: "module",
  },
});

tester.run("no-bare-ruby-compat-import", rule, {
  valid: [
    { filename: LIB, code: 'import { rbFSend } from "@blazetrails/ruby-compat/object";' },
    { filename: LIB, code: 'import type { Hash } from "@blazetrails/ruby-compat";' },
    { filename: LIB, code: 'import { type Hash, type Range } from "@blazetrails/ruby-compat";' },
    { filename: LIB, code: 'export type { Hash } from "@blazetrails/ruby-compat";' },
    {
      filename: LIB,
      code: 'declare module "@blazetrails/ruby-compat" { interface ConstantTable { Post: unknown } }',
    },
    { filename: LIB, code: 'import type rc = require("@blazetrails/ruby-compat");' },
    { filename: LIB, code: 'import rc = require("@blazetrails/ruby-compat/object");' },
    { filename: LIB, code: "import Hash = RubyCompat.Hash;" },
    { filename: UNENROLLED, code: 'import { rbFSend } from "@blazetrails/ruby-compat";' },
    {
      filename: "packages/activerecord/test/relation.test.ts",
      code: 'import { rbFSend } from "@blazetrails/ruby-compat";',
    },
    {
      filename: UNENROLLED,
      options: [["activerecord"]],
      code: 'import { rbFSend } from "@blazetrails/ruby-compat";',
    },
  ],
  invalid: [
    {
      filename: LIB,
      code: 'import { rbFSend } from "@blazetrails/ruby-compat";',
      errors: [{ messageId: "bare" }],
    },
    {
      filename: LIB,
      code: 'import { rbFSend, type Hash } from "@blazetrails/ruby-compat";',
      errors: [{ messageId: "bare" }],
    },
    { filename: LIB, code: 'import "@blazetrails/ruby-compat";', errors: [{ messageId: "bare" }] },
    {
      filename: LIB,
      code: 'import * as rc from "@blazetrails/ruby-compat";',
      errors: [{ messageId: "bare" }],
    },
    {
      filename: LIB,
      code: 'export { rbFSend } from "@blazetrails/ruby-compat";',
      errors: [{ messageId: "bare" }],
    },
    {
      filename: LIB,
      code: 'export * from "@blazetrails/ruby-compat";',
      errors: [{ messageId: "bare" }],
    },
    {
      filename: LIB,
      code: 'export * as rc from "@blazetrails/ruby-compat";',
      errors: [{ messageId: "bare" }],
    },
    {
      filename: LIB,
      code: 'import rc = require("@blazetrails/ruby-compat");',
      errors: [{ messageId: "bare" }],
    },
    {
      filename: LIB,
      code: 'const m = await import("@blazetrails/ruby-compat");',
      errors: [{ messageId: "bare" }],
    },
    {
      filename: UNENROLLED,
      options: [["unenrolled"]],
      code: 'import { rbFSend } from "@blazetrails/ruby-compat";',
      errors: [{ messageId: "bare" }],
    },
  ],
});

describe("no-bare-ruby-compat-import enrollment", () => {
  it("names the package whose lib holds the file", () => {
    const at = (file) => enrolledLib(file, ENROLLED);
    expect(at("/repo/packages/arel/lib/nodes/node.ts")).toBe("packages/arel/lib");
    expect(at("packages/arel/test/nodes/node.test.ts")).toBeNull();
    expect(at("packages/unenrolled/lib/message.ts")).toBeNull();
  });

  it("enrolls nothing without a list, and the root lib of one gem by `.`", () => {
    expect(enrolledPackages("/one-gem/lib/a.ts")).toEqual([]);
    expect(enrolledLib("/one-gem/lib/a.ts", ["."])).toBe("lib");
    expect(enrolledLib("/one-gem/test/a.test.ts", ["."])).toBeNull();
  });

  it("holds the eight packages already at zero, sorted", () => {
    for (const pkg of [
      "activerecord",
      "activesupport",
      "activemodel",
      "actionpack",
      "actionview",
      "arel",
      "rack",
      "trailties",
    ]) {
      expect(ENROLLED).toContain(pkg);
    }
    expect(ENROLLED).toEqual([...ENROLLED].sort());
  });
});
