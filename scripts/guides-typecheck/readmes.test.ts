import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "../type-tests/type-tests.js";
import { declaresModel, errorsByPackage, readmeFaults, syntaxErrors } from "./readmes.js";

describe("declaresModel", () => {
  it("holds of a model and of a static block", () => {
    expect(declaresModel("class Post extends ApplicationRecord {}")).toBe(true);
    expect(declaresModel("class Post extends Base {}")).toBe(true);
    expect(declaresModel("class C {\n  static {\n  }\n}")).toBe(true);
    expect(declaresModel("await Post.find(1);")).toBe(false);
  });
});

describe("syntaxErrors", () => {
  it("names the README and the line of a block that does not parse", () => {
    const block = {
      file: path.join(REPO_ROOT, "packages/rack/README.md"),
      startLine: 10,
      code: "const a = 1;\nconst = 2;",
      skip: false,
    };
    expect(syntaxErrors(block)[0]).toMatch(/^packages\/rack\/README\.md:11:7: error TS\d+: /);
    expect(syntaxErrors({ ...block, code: "const a: number = 1;" })).toEqual([]);
  });
});

describe("errorsByPackage", () => {
  it("groups errors with their continuation lines, and rejects other output", () => {
    const first = "packages/rack/README.md:3:1: error TS2322: Type 'A'\n  is not 'B'.";
    const second = "packages/jwt/README.md:9:1: error TS2304: Cannot find name 'x'.";
    expect(errorsByPackage(`${first}\n${second}\n`)).toEqual(
      new Map([
        ["rack", [first]],
        ["jwt", [second]],
      ]),
    );
    expect(() => errorsByPackage("error TS5083: Cannot read file")).toThrow("README check failed");
  });
});

describe("readmeFaults", () => {
  it("faults a README that fails off the list, and one that passes on it", () => {
    const errors = new Map([["rack", ["e"]]]);
    expect(readmeFaults(["rack"], errors)).toEqual([]);
    expect(readmeFaults([], errors)).toEqual(["packages/rack/README.md: 1 type errors"]);
    expect(readmeFaults(["jwt", "rack"], errors)).toEqual([
      expect.stringContaining("packages/jwt/README.md type-checks"),
    ]);
  });
});
