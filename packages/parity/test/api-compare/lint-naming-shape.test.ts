import { describe, expect, it } from "vitest";
import type { MethodInfo } from "@blazetrails/parity/types";
import { nameShape } from "../../lib/api-compare/naming-shape.js";
import {
  countRows,
  dimensionOf,
  parseNameStatus,
  rises,
  type Row,
} from "../../lib/api-compare/lint-naming-shape.js";

const method = (over: Partial<MethodInfo>): MethodInfo => ({
  name: "_foo",
  visibility: "public",
  params: [],
  ...over,
});

const row = (file: string, name: string, dimension: Row["dimension"] = "invented"): Row => ({
  pkg: "activerecord",
  file,
  line: 1,
  name,
  dimension,
});

describe("dimensionOf", () => {
  it("counts a public untagged invented name and not a TS-private one", () => {
    expect(dimensionOf(method({ shape: "invented" }))).toBe("invented");
    expect(dimensionOf(method({ shape: "invented", visibility: "private" }))).toBeNull();
  });

  it("counts a bare-@internal invented name, and not one that also carries a receipt", () => {
    expect(dimensionOf(method({ shape: "invented", internal: true }))).toBe("invented");
    const receipted = method({ internal: true, noRailsEquivalent: "PERMANENT" });
    receipted.shape = nameShape(receipted, { methods: new Map(), ivars: new Set() });
    expect(dimensionOf(receipted)).toBeNull();
  });

  it("counts a receipt on a paired name as receiptedCounterpart", () => {
    expect(dimensionOf(method({ shape: "receipted-counterpart", internal: true }))).toBe(
      "receiptedCounterpart",
    );
  });

  it("counts a public ivar mirror as ivarPublic", () => {
    expect(dimensionOf(method({ shape: "ivar" }))).toBe("ivarPublic");
    expect(dimensionOf(method({ shape: "ivar", internal: true }))).toBeNull();
  });

  it("leaves Rails underscores, receipts and plain names alone", () => {
    for (const shape of ["rails-underscore", "receipted", "plain"] as const) {
      expect(dimensionOf(method({ shape }))).toBeNull();
    }
  });
});

describe("rises", () => {
  it("reds a file that gains one invented public _foo", () => {
    const changes = parseNameStatus("activerecord", "M\tpackages/activerecord/lib/core.ts\n");
    const base = countRows([row("core.ts", "_a")]);
    const head = countRows([row("core.ts", "_a"), row("core.ts", "_foo")]);
    expect(rises(changes, base, head)).toEqual([
      { where: "core.ts", dimension: "invented", base: 1, head: 2 },
    ]);
  });

  it("passes a pure rename of a debt-carrying file", () => {
    const changes = parseNameStatus(
      "activerecord",
      "R100\tpackages/activerecord/lib/core.ts\tpackages/activerecord/lib/core-two.ts\n",
    );
    expect(changes).toEqual([{ base: "core.ts", head: "core-two.ts" }]);
    const base = countRows([row("core.ts", "_a")]);
    const head = countRows([row("core-two.ts", "_a")]);
    expect(rises(changes, base, head)).toEqual([]);
  });

  it("compares an unpaired split through the package sum", () => {
    const changes = parseNameStatus(
      "activerecord",
      "M\tpackages/activerecord/lib/core.ts\nA\tpackages/activerecord/lib/core-split.ts\n",
    );
    const base = countRows([row("core.ts", "_a"), row("core.ts", "_b")]);
    const moved = countRows([row("core.ts", "_a"), row("core-split.ts", "_b")]);
    expect(rises(changes, base, moved)).toEqual([]);
    const grew = countRows([
      row("core.ts", "_a"),
      row("core-split.ts", "_b"),
      row("core-split.ts", "_c"),
    ]);
    expect(rises(changes, base, grew)).toEqual([
      { where: "(package sum)", dimension: "invented", base: 2, head: 3 },
    ]);
  });

  it("ignores tests and files outside the package src", () => {
    expect(
      parseNameStatus(
        "activerecord",
        "M\tpackages/activerecord/lib/core.test.ts\nM\tpackages/activemodel/lib/model.ts\n",
      ),
    ).toEqual([]);
  });
});
