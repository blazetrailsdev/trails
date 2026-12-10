import { describe, expect, it } from "vitest";
import { npmDependencies, npmDependencyLines } from "./npm-dependencies.js";

describe("npmDependencies", () => {
  it("lists non-workspace dependencies, optional and peer ones marked", () => {
    const deps = npmDependencies({
      dependencies: { "@blazetrails/activesupport": "workspace:*", tinyglobby: "^0.2.16" },
      optionalDependencies: { bcrypt: "^6.0.0" },
      peerDependencies: { ioredis: ">=6.0.0", pg: ">=8.19.0", "local-thing": "workspace:^" },
      peerDependenciesMeta: { ioredis: { optional: true } },
    });
    expect(deps).toEqual([
      { name: "bcrypt", range: "^6.0.0", kind: "optional" },
      { name: "ioredis", range: ">=6.0.0", kind: "optional peer" },
      { name: "pg", range: ">=8.19.0", kind: "peer" },
      { name: "tinyglobby", range: "^0.2.16", kind: "dependency" },
    ]);
  });

  it("lists an npm alias under its real name and range", () => {
    expect(
      npmDependencies({
        dependencies: {
          "typescript-5": "npm:typescript@5.9.3",
          s3: "npm:@aws-sdk/client-s3@^3",
          lp: "npm:left-pad",
        },
      }),
    ).toEqual([
      { name: "@aws-sdk/client-s3", range: "^3", kind: "dependency" },
      { name: "left-pad", range: "*", kind: "dependency" },
      { name: "typescript", range: "5.9.3", kind: "dependency" },
    ]);
  });

  it("lets optionalDependencies override dependencies", () => {
    expect(
      npmDependencies({ dependencies: { bcrypt: "^6" }, optionalDependencies: { bcrypt: "^6" } }),
    ).toEqual([{ name: "bcrypt", range: "^6", kind: "optional" }]);
  });

  it("ignores devDependencies", () => {
    expect(npmDependencies({ devDependencies: { vitest: "^3" } } as never)).toEqual([]);
  });
});

describe("npmDependencyLines", () => {
  it("says so when there are none", () => {
    expect(npmDependencyLines([]).join("\n")).toContain(
      "## npm dependencies\n\nNone: this package depends only on trails packages.",
    );
  });

  it("links each package to npm and escapes pipes in ranges", () => {
    const text = npmDependencyLines([
      { name: "@aws-sdk/client-s3", range: "^15 || ^16", kind: "optional peer" },
    ]).join("\n");
    expect(text).toContain(
      "| [`@aws-sdk/client-s3`](https://www.npmjs.com/package/@aws-sdk/client-s3) | `^15 \\|\\| ^16` | optional peer |",
    );
  });
});
