import { describe, expect, it } from "vitest";
import { boundariesOf, withoutBoundaries } from "../../parity/boundaries.js";
import { compare } from "../../parity/compare.js";
import { FAMILIES, generate } from "../../parity/generate.js";
import { Oracle } from "../../parity/oracle.js";
import { byteDiff, firstDifference, opcodeAt } from "../../parity/report.js";
import { evaluate } from "../../parity/surfaces.js";
import { int, str, type Case } from "../../parity/value-spec.js";

const base64 = (hex: string): string => Buffer.from(hex, "hex").toString("base64");

describe("parity generate", () => {
  const run = (...args: Parameters<typeof generate>) => JSON.stringify([...generate(...args)]);

  it("gives the same cases for a seed and others for another", () => {
    expect(run(7, 2000)).toBe(run(7, 2000));
    expect(run(7, 2000)).not.toBe(run(8, 2000));
  });

  it("covers a run once with its shards", () => {
    const shards = [1, 2, 3].flatMap((shard) => [
      ...generate(7, 1500, undefined, { shard, shards: 3 }),
    ]);
    shards.sort((a, b) => a.iteration - b.iteration);
    expect(JSON.stringify(shards)).toBe(run(7, 1500));
  });

  it("runs a family's edge cases first, then that family alone", () => {
    const cases = [...generate(1, FAMILIES.int.edges.length + 50, "int")];
    expect(cases.slice(0, FAMILIES.int.edges.length)).toMatchObject(FAMILIES.int.edges);
    expect(new Set(cases.map(({ spec }) => spec.t))).toEqual(new Set(["int"]));
    expect(() => [...generate(1, 1, "nope")]).toThrow("no family nope");
  });
});

describe("parity report", () => {
  it("finds the first difference and names the opcode on each side", () => {
    expect(byteDiff(base64("92A161CB3FF0000000000000"), base64("92A16101"))).toBe(
      [
        "  first difference at byte 3",
        "  gem:    float 64 (0xcb)",
        `          ${base64("92A161CB3FF0000000000000")}`,
        "  trails: positive fixint (0x01)",
        `          ${base64("92A16101")}`,
      ].join("\n"),
    );
  });

  it("reads inside a token and past the end", () => {
    const bytes = Buffer.from("C70A09", "hex");
    expect(opcodeAt(bytes, 0)).toBe("ext 8 (0xc7)");
    expect(opcodeAt(bytes, 2)).toBe("ext 8 at 0, byte 2 of it (0x09)");
    expect(opcodeAt(bytes, 3)).toBe("end of payload");
    expect(firstDifference(bytes, bytes.subarray(0, 2))).toBe(2);
  });
});

describe("parity compare", () => {
  const kase: Case = { surface: "native", spec: { t: "array", v: [int(1), str("a")] } };
  const result = evaluate(kase);

  it("answers null for equal results", () => {
    expect(compare(result, evaluate(kase))).toBeNull();
  });

  it("tells a dump, a load and an error divergence apart", () => {
    expect(compare({ ...result, bytes: base64("90") }, result)?.kind).toBe("dump");
    expect(compare({ ...result, loaded: '["nil"]' }, result)?.kind).toBe("load");
    const error = { phase: "load", class: "MessagePack::StackError", message: "" };
    expect(compare({ ...result, error }, result)?.kind).toBe("error");
    expect(compare({ ...result, repacked: base64("90") }, result)?.kind).toBe("reload");
  });
});

describe("parity boundaries", () => {
  it("replaces only the sub-spec that triggers one", () => {
    const kase: Case = { surface: "native", spec: { t: "array", v: [str(":a"), int(1)] } };
    expect(boundariesOf(kase)).toHaveLength(1);
    expect(withoutBoundaries(kase).spec).toEqual({ t: "array", v: [{ t: "nil" }, int(1)] });
    expect(boundariesOf(withoutBoundaries(kase))).toEqual([]);
  });

  it("leaves no boundary in any edge case", () => {
    for (const { edges } of Object.values(FAMILIES)) {
      for (const kase of edges) expect(boundariesOf(withoutBoundaries(kase))).toEqual([]);
    }
  });
});

describe("parity oracle", () => {
  const spawn = (script: string) => new Oracle(process.execPath, ["-e", script]);

  it("answers each case in order over one process", async () => {
    const oracle = spawn(
      `require("readline").createInterface({ input: process.stdin }).on("line", (line) =>
        console.log(JSON.stringify({ loaded: JSON.parse(line).spec.v, factory: String(process.pid) })))`,
    );
    const results = await Promise.all(
      ["1", "2", "3"].map((v) => oracle.run({ surface: "native", spec: int(v) })),
    );
    oracle.close();
    expect(results.map(({ loaded }) => loaded)).toEqual(["1", "2", "3"]);
    expect(new Set(results.map(({ factory }) => factory)).size).toBe(1);
  });

  it("fails pending and later cases with its stderr when it dies", async () => {
    const oracle = spawn(`console.error("msgpack 1.8.0 is required"); process.exitCode = 3`);
    const kase: Case = { surface: "native", spec: int(1) };
    await expect(oracle.run(kase)).rejects.toThrow(
      "the oracle exited with 3\nmsgpack 1.8.0 is required",
    );
    await expect(oracle.run(kase)).rejects.toThrow("the oracle exited with 3");
  });
});
