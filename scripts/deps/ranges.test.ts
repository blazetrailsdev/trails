import { describe, expect, it } from "vitest";

import { untestedLines, untestedPublishedRanges } from "./ranges.js";
import { installedVersions, manifests, readRoot } from "./workspace.js";

describe("published ranges", () => {
  it("admit no release line CI does not install", async () => {
    expect(untestedPublishedRanges(await manifests(), await installedVersions())).toEqual([]);
  });
});

describe("untestedLines", () => {
  it.each([
    ["^7.0.0", ["7.3.1"], []],
    ["~7.1", ["7.3.1"], []],
    ["0.0.20", ["0.0.20"], []],
    ["^0.7.4", ["0.7.5"], []],
    ["npm:typescript@5.9.3", ["5.9.3"], []],
    ["7.1.1-rc", ["7.1.1-rc"], []],
    [">=3.18.2 <3.20.0", ["3.19.0"], []],
    [">= 3.0.0 < 4", ["3.2.4"], []],
    [">=8.19.0", ["8.23.0"], ["every version after 8"]],
    ["*", ["1.0.0"], ["0.0", "every version after 0.0"]],
    ["^15.0.0 || ^16.0.0", ["16.1.0"], ["15"]],
    [">=0.7.4 <0.9.0", ["0.7.5"], ["0.8"]],
    [">=0.7.4 <2.0.0", ["0.7.5"], ["every 0.x after 0.7", "1"]],
    [">=2.0.0 <=4.1.0", ["2.0.0", "3.0.0"], ["4"]],
    ["^2.0.0", [], ["2"]],
  ])("%s against %j leaves %j", (range, installed, expected) => {
    expect(untestedLines(range, installed)).toEqual(expected);
  });

  it("refuses a range it cannot read", () => {
    expect(() => untestedLines("1.0.0 - 2.0.0", [])).toThrow("unsupported range: -");
  });
});

it("pnpm-lock.yaml is one YAML document", async () => {
  expect((await readRoot("pnpm-lock.yaml")).match(/^---(\s|$)/gm)).toBeNull();
});
