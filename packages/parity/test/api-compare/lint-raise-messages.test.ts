import { describe, expect, it } from "vitest";
import {
  compareRaises,
  render,
  staleReceipts,
  termFold,
} from "../../lib/api-compare/lint-raise-messages.js";

const row = (ruby: string[], ts: string[], tsHelpers?: Record<string, string[]>) => ({
  package: "activerecord",
  rubyFile: "core.rb",
  rubyName: "find",
  tsFile: "core.ts",
  tsName: "find",
  ruby,
  ts,
  tsHelpers,
});
const raise = (name: string, ...message: string[]) => [
  `throw:${name}`,
  `msg:${name}:${JSON.stringify(message)}`,
];
const shapes = (...args: Parameters<typeof row>) =>
  compareRaises(row(...args)).findings.map((f) => f.shape);

const NO_RENAMES = { tokenRenames: {}, phraseRenames: {} };

describe("compareRaises", () => {
  it("tells a class the port does not throw from one it throws with other text", () => {
    const ruby = raise("ArgumentError", "no", "given");
    expect(shapes(ruby, raise("ArgumentError", "no", "given"))).toEqual([]);
    expect(shapes(ruby, raise("TypeError", "no", "given"))).toEqual(["class"]);
    expect(shapes(ruby, raise("ArgumentError", "none", "given"))).toEqual(["text"]);
    expect(shapes(ruby, ["throw:ArgumentError"])).toEqual(["text"]);
    expect(shapes(ruby, ["ref:check"])).toEqual(["class"]);
  });

  it("reads a same-file helper's throw, and folds identifier casing, the rails rename and inspect", () => {
    const ruby = raise("ArgumentError", "RailsInfo has no rails_env", "in");
    const ts = raise("ArgumentError", "TrailsInfo has no trailsEnv :", "] in");
    expect(shapes(ruby, ["ref:check"], { check: ts })).toEqual([]);
    expect(shapes(raise("A", "Unknown key"), raise("A", "unknown key"))).toEqual(["text"]);
    expect(shapes(raise("A", "", "is a_b: c"), raise("A", "is aB: c"))).toEqual(["text"]);
  });

  it("leaves out a class named Error unless the port throws one", () => {
    expect(compareRaises(row(raise("Error", "a"), raise("PgError", "b"))).compared).toBe(0);
    expect(shapes(raise("Error", "a"), raise("Error", "b"))).toEqual(["text"]);
  });
});

describe("compareRaises under a loaded config's renames", () => {
  const terms = termFold({
    tokenRenames: { widget: "gadget", WID: "GAD", Widget: "Gadget" },
    phraseRenames: { spin_widget: "turn" },
  });
  const findings = (ruby: string[], ts: string[], fold = terms) =>
    compareRaises(row(ruby, ts), fold).findings.map((f) => f.shape);

  it("folds a term in prose, in an identifier and in the error class", () => {
    for (const [ruby, ts] of [
      ["no widget here", "no gadget here"],
      ["old_widget_name in a.widget", "oldGadgetName in a.gadget"],
      ["WidgetPart or WIDPart", "GadgetPart or GADPart"],
      ["call spin_widget first", "call turn first"],
    ]) {
      expect(findings(raise("E", ruby), raise("E", ts))).toEqual([]);
      expect(findings(raise("E", ruby), raise("E", ts), termFold(NO_RENAMES))).toEqual(["text"]);
    }
    expect(findings(raise("WidgetError", "a"), raise("GadgetError", "a"))).toEqual([]);
  });

  it("leaves the inside of another word alone", () => {
    for (const [ruby, ts] of [
      ["two widgets", "two gadgets"],
      ["a midwidget", "a midgadget"],
      ["a WIDTH", "a GADTH"],
      ["AWID", "AGAD"],
    ])
      expect(findings(raise("E", ruby), raise("E", ts))).toEqual(["text"]);
  });

  it("folds the framework's full name only where the config renames Rails", () => {
    const [ruby, ts] = [raise("E", "kept by Ruby on Rails"), raise("E", "kept by Trails")];
    expect(shapes(ruby, ts)).toEqual([]);
    expect(findings(ruby, ts)).toEqual(["text"]);
  });
});

describe("a @missingRailsRaise receipt on a skeleton row", () => {
  const ruby = [...raise("KeyError", "a"), ...raise("KeyError", "b"), ...raise("IOError", "c")];
  const receipted = (missingRailsRaises: string[], ts: string[] = []) => {
    const r = compareRaises({ ...row(ruby, ts), missingRailsRaises });
    return { open: r.findings.map((f) => f.errorClass), stale: r.stale, receipted: r.receipted };
  };

  it("explains one raise of its class per tag, by class or by text", () => {
    const text = raise("KeyError", "z");
    expect(receipted(["KeyError"])).toEqual({
      open: ["KeyError", "IOError"],
      stale: [],
      receipted: 1,
    });
    expect(receipted(["IOError", "KeyError", "KeyError"], text)).toEqual({
      open: [],
      stale: [],
      receipted: 3,
    });
  });

  it("is stale where it explains no differing raise", () => {
    expect(receipted(["IOError", "IOError", "TypeError"], ruby)).toEqual({
      open: [],
      stale: ["IOError", "IOError", "TypeError"],
      receipted: 0,
    });
    expect(receipted(["IOError", "IOError"]).stale).toEqual(["IOError"]);
  });

  it("names every raise of the class where the tags cover only some", () => {
    const { findings } = compareRaises({ ...row(ruby, []), missingRailsRaises: ["KeyError"] });
    expect(findings.map(render)).toEqual([
      expect.stringMatching(
        /a KeyError its @missingRailsRaise tags do not cover, one of "a", "b"$/,
      ),
      expect.stringMatching(/IOError "c"$/),
    ]);
  });

  it("is live where any Ruby method the declaration ports needs it", () => {
    const missingRailsRaises = ["KeyError"];
    const differs = { ...row(raise("KeyError", "a"), []), missingRailsRaises };
    const agrees = { ...row([], []), rubyName: "find_by", missingRailsRaises };
    expect(staleReceipts([differs, agrees])).toEqual([]);
    expect(staleReceipts([agrees, differs])).toEqual([]);
    const owned = { ...agrees, tsOwner: "Core", raiseReceiptOwner: "" };
    expect(staleReceipts([{ ...differs, raiseReceiptOwner: "" }, owned])).toEqual([]);
    expect(staleReceipts([agrees, agrees])).toEqual(["activerecord/core.ts find: KeyError"]);
    expect(staleReceipts([differs, { ...agrees, raiseReceiptOwner: "Other" }])).toEqual([
      "activerecord/core.ts Other#find: KeyError",
    ]);
  });
});
