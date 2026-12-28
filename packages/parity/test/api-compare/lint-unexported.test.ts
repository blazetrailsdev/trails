import { describe, expect, it } from "vitest";
import {
  entryFiles,
  isSeated,
  loadedFiles,
  parseExports,
  reachedNames,
  reachedThroughHost,
} from "../../lib/api-compare/lint-unexported.js";

const sources = new Map<string, string>([
  [
    "index.ts",
    [
      'export { Table } from "./table.js";',
      'export * from "./helpers/index.js";',
      'import { Inner as Renamed } from "./inner.js";',
      "export { Renamed };",
      'import "./nodes/not.js";',
    ].join("\n"),
  ],
  ["table.ts", "export class Table {}\nexport class Hidden {}"],
  ["inner.ts", "export class Inner {}"],
  ["helpers/index.ts", 'export { stylesheetLinkTag } from "./asset-tag-helper.js";'],
  [
    "helpers/asset-tag-helper.ts",
    "export function stylesheetLinkTag() {}\nexport function javascriptIncludeTag() {}",
  ],
  ["nodes/not.ts", 'export class Not {}\nconstSet(Nodes, "Not", Not);'],
]);

describe("parity:api:exports", () => {
  it("follows named, star and re-exported-import edges from an entry", () => {
    const reached = reachedNames(sources, ["index.ts"]);
    expect(reached.has("table.ts::Table")).toBe(true);
    expect(reached.has("inner.ts::Inner")).toBe(true);
    expect(reached.has("helpers/asset-tag-helper.ts::stylesheetLinkTag")).toBe(true);
  });

  it("does not reach a ported name the entry never exports, as javascriptIncludeTag before trails#10792", () => {
    const reached = reachedNames(sources, ["index.ts"]);
    expect(reached.has("helpers/asset-tag-helper.ts::javascriptIncludeTag")).toBe(false);
    expect(reached.has("table.ts::Hidden")).toBe(false);
  });

  it("reaches a class seated on a namespace in a loaded file", () => {
    expect(loadedFiles(sources, ["index.ts"]).has("nodes/not.ts")).toBe(true);
    expect(isSeated("Not", sources.get("nodes/not.ts")!)).toBe(true);
    expect(isSeated("Not", "export class Not {}")).toBe(false);
  });

  it("reaches a helper through its host module", () => {
    const source = "export function freshWhen() {}\nexport const ConditionalGet = { freshWhen };";
    expect(reachedThroughHost("freshWhen", source, true)).toBe(true);
    expect(reachedThroughHost("freshWhen", source, false)).toBe(false);
    expect(reachedThroughHost("freshWhen", "export function freshWhen() {}", true)).toBe(false);
  });

  it("reaches a ClassMethods only through a concern that carries it", () => {
    const alone = "export const ClassMethods = { x() {} };\nexport const Redirecting = {};";
    expect(reachedThroughHost("ClassMethods", alone, true)).toBe(false);
    const carried = alone.replace("= {};", "= { ClassMethods };");
    expect(reachedThroughHost("ClassMethods", carried, true)).toBe(true);
    expect(reachedThroughHost("ClassMethods", carried, false)).toBe(false);
  });

  it("maps a wildcard exports target onto every file it matches", () => {
    const files = ["index.ts", "cache/file-store.ts", "cache/store.ts", "other.ts"];
    const entries = entryFiles(
      { ".": { default: "./dist/index.js" }, "./cache/*": { default: "./dist/cache/*.js" } },
      files,
      (t) => (t.startsWith("./dist/") ? t.slice(7).replace(/\.js$/, ".ts") : null),
    );
    expect(entries.sort()).toEqual(["cache/file-store.ts", "cache/store.ts", "index.ts"]);
  });

  it("does not reach a name only re-exported as a type", () => {
    const typeOnly = new Map([
      [
        "index.ts",
        'import type { X } from "./x.js";\nexport type { X };\nexport { type Y } from "./x.js";',
      ],
      ["x.ts", "export class X {}\nexport class Y {}"],
    ]);
    const reached = reachedNames(typeOnly, ["index.ts"]);
    expect(reached.has("x.ts::X")).toBe(false);
    expect(reached.has("x.ts::Y")).toBe(false);
  });

  it("reads declarations and local export lists", () => {
    const mod = parseExports("export const A = 1;\nconst b = 2;\nexport { b as B };");
    expect([...mod.local].sort()).toEqual(["A", "b"]);
  });
});
