import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import pending from "../../parity/type-tests-pending.json" with { type: "json" };
import {
  importsOutsideTypeTests,
  packagesWithTypeTests,
  pendingFaults,
  publishedPackages,
} from "./type-tests.js";

describe("the pending list", () => {
  it("finds each published package with a type test or on the pending list, never both", () => {
    expect(pendingFaults(pending, publishedPackages(), packagesWithTypeTests())).toEqual([]);
  });

  it("faults a package in neither place, in both, or gone, and an unsorted list", () => {
    const published = ["jwt", "parity", "pundit", "rack"];
    expect(pendingFaults(["pundit"], published, ["jwt", "rack"])).toEqual([]);
    expect(pendingFaults([], published, ["jwt", "rack"])).toEqual([
      expect.stringContaining("pundit has no type test"),
    ]);
    expect(pendingFaults(["jwt", "pundit"], published, ["jwt", "rack"])).toEqual([
      expect.stringContaining("jwt has a type test"),
    ]);
    expect(pendingFaults(["gone", "parity"], published, ["jwt", "pundit", "rack"])).toEqual([
      expect.stringContaining("gone is listed"),
      expect.stringContaining("parity is listed"),
    ]);
    expect(pendingFaults(["pundit", "jwt"], published, ["rack"])).toEqual([
      "the list is not sorted",
    ]);
  });
});

describe("importsOutsideTypeTests", () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "type-tests-"));
    fs.mkdirSync(path.join(root, "packages/a/dx-tests/virtualized"), { recursive: true });
  });

  afterEach(() => fs.rmSync(root, { recursive: true }));

  it("flags an import that leaves dx-tests, and no other", () => {
    fs.writeFileSync(
      path.join(root, "packages/a/dx-tests/a.test-d.ts"),
      [
        'import { a } from "@blazetrails/a";',
        'import type { B } from "../lib/b.js";',
        'import view from "./fixtures/show.html.tse";',
        'type C = import("../dist/c.js").C;',
      ].join("\n"),
    );
    fs.writeFileSync(
      path.join(root, "packages/a/dx-tests/virtualized/b.ts"),
      'import { view } from "../view.js";\nimport { d } from "../../lib/d.js";\n',
    );
    expect(importsOutsideTypeTests(root)).toEqual([
      "packages/a/dx-tests/a.test-d.ts: ../lib/b.js",
      "packages/a/dx-tests/a.test-d.ts: ../dist/c.js",
      "packages/a/dx-tests/virtualized/b.ts: ../../lib/d.js",
    ]);
  });
});
