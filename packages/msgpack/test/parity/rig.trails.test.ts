import { describe, expect, it } from "vitest";
import { boundariesOf, withoutBoundaries } from "../../parity/boundaries.js";
import { compare } from "../../parity/compare.js";
import { FAMILIES, generate, Random } from "../../parity/generate.js";
import { parseOptions } from "../../parity/options.js";
import { Oracle } from "../../parity/oracle.js";
import { byteDiff, firstDifference, opcodeAt } from "../../parity/report.js";
import { evaluate } from "../../parity/surfaces.js";
import { children, int, str, sym, type Case, type Spec } from "../../parity/value-spec.js";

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

  it("puts every ext type but 127 in each container of the layer families", () => {
    const ext = [
      ...["sym", "bigdecimal", "rational", "complex", "datetime", "date", "time", "twz"],
      ...["timezone", "duration", "range", "set", "uri", "ipaddr", "pathname", "regexp"],
      ...["hwia", "safebuffer", "oversized"],
    ];
    const held: Record<string, Set<string>> = {
      array: new Set(),
      map: new Set(),
      set: new Set(),
      hwia: new Set(),
    };
    const keys = new Set<string>();
    const typeOf = (spec: Spec): string => {
      if (spec.t !== "int") return spec.t;
      const n = BigInt(spec.v);
      return BigInt.asIntN(64, n) === n || BigInt.asUintN(64, n) === n ? "int" : "oversized";
    };
    const visit = (spec: Spec): void => {
      if (spec.t === "map" || spec.t === "hwia") {
        for (const [key, v] of spec.v) {
          keys.add(`${spec.t} ${key.t}`);
          held[spec.t].add(typeOf(v));
        }
      } else if (spec.t === "array" || spec.t === "set") {
        for (const v of spec.v) held[spec.t].add(typeOf(v));
      }
      children(spec).forEach(visit);
    };
    const r = new Random(1, 1);
    for (let i = 0; i < 20000; i++) visit(FAMILIES.coder.random(r));
    for (const [container, types] of Object.entries(held)) {
      expect([...types], container).toEqual(expect.arrayContaining(ext));
    }
    expect([...keys]).toEqual(expect.arrayContaining(["map sym", "hwia sym"]));
  });

  it("runs a family's edge cases first, then that family alone", () => {
    const cases = [...generate(1, FAMILIES.int.edges.length + 50, "int")];
    expect(cases.slice(0, FAMILIES.int.edges.length)).toMatchObject(FAMILIES.int.edges);
    expect(new Set(cases.map(({ spec }) => spec.t))).toEqual(new Set(["int"]));
    expect(() => [...generate(1, 1, "nope")]).toThrow("no family nope");
  });
});

describe("parity options", () => {
  it("rejects numbers and shards that would run nothing", () => {
    for (const args of [
      ["--iterations", "10k"],
      ["--iterations", "0"],
      ["--iterations", ""],
      ["--seed", "1.5"],
      ["--max", "0"],
      ["--shard", "2"],
      ["--shard", "0/2"],
      ["--shard", "3/2"],
      ["--only", "nope"],
    ]) {
      expect(() => parseOptions(args), args.join(" ")).toThrow(args[1]);
    }
    expect(parseOptions(["--shard", "2/3", "--seed", "0"])).toMatchObject({
      seed: 0,
      iterations: 10000,
      shard: 2,
      shards: 3,
    });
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
    const kase: Case = {
      surface: "native",
      spec: { t: "array", v: [{ t: "str", enc: "UTF-8", bytes: "FF" }, int(1)] },
    };
    expect(boundariesOf(kase)).toHaveLength(1);
    expect(withoutBoundaries(kase).spec).toEqual({ t: "array", v: [{ t: "nil" }, int(1)] });
    expect(boundariesOf(withoutBoundaries(kase))).toEqual([]);
  });

  it("keeps what a container holds", () => {
    const uri: Spec = { t: "uri", v: "http://example.com/" };
    const decimal: Spec = { t: "bigdecimal", v: "1" };
    const containers: [Spec, Spec[]][] = [
      ...(["map", "hwia"] as const).flatMap((t): [Spec, Spec[]][] => [
        [
          {
            t,
            v: [
              [str("2"), uri],
              [str("1"), decimal],
            ],
          },
          [uri, decimal],
        ],
      ]),
      [{ t: "set", v: [uri, decimal] }, [uri, decimal]],
    ];
    for (const [spec, held] of containers) {
      const kase: Case = { surface: "extensions", spec };
      expect(boundariesOf(kase)).toHaveLength(1);
      expect(children(withoutBoundaries(kase).spec)).toEqual(expect.arrayContaining(held));
      expect(boundariesOf(withoutBoundaries(kase))).toEqual([]);
    }
  });

  it("reads a Hash that a HashWithIndifferentAccess converts as one", () => {
    const pairs: [Spec, Spec][] = [
      [str("a"), int(1)],
      [sym("1"), int(2)],
    ];
    const receipts = (spec: Spec) =>
      boundariesOf({ surface: "extensions", spec }).map(({ receipt }) => receipt);
    const hwia = (v: Spec): Spec => ({ t: "hwia", v: [[str("k"), v]] });
    const unpacked = 'PERMANENT packages/msgpack/CLAUDE.md "The unpacker is its own read loop"';
    expect(receipts({ t: "hwia", v: pairs })).toEqual([unpacked]);
    expect(receipts(hwia({ t: "map", v: pairs }))).toEqual([unpacked]);
    expect(receipts(hwia({ t: "array", v: [{ t: "map", v: pairs }] }))).toEqual([unpacked]);
    expect(receipts(hwia({ t: "set", v: [{ t: "map", v: pairs }] }))).toEqual([]);
    expect(receipts({ t: "map", v: pairs })).toEqual([]);
  });

  it("reads the values in packed and streamed bytes", () => {
    const receipts = (spec: Spec) =>
      boundariesOf({ surface: "extensions", spec }).map(({ note }) => note);
    const lossy = "a JS string holds no invalid UTF-8";
    expect(receipts({ t: "packed", bytes: "92A1FF" })).toEqual([lossy]);
    expect(receipts({ t: "packed", bytes: "C401FF" })).toEqual([]);
    const spec: Spec = {
      t: "stream",
      factory: "native",
      opts: [],
      ops: [["feed", "C4"], ["reset"], ["feed", "A1"], ["feed", "FF"], ["read"]],
    };
    expect(receipts(spec)).toEqual([lossy]);
    expect(withoutBoundaries({ surface: "stream", spec }).spec).toEqual({ ...spec, ops: [] });
  });

  it("reads an ext a stream's factory does not register as opaque", () => {
    const notes = (factory: "timestamp" | "extensions"): string[] =>
      boundariesOf({
        surface: "stream",
        spec: { t: "stream", factory, opts: [], ops: [["feed", "D71203CF000AAAAAAAAAA1FF"]] },
      }).map(({ note }) => note);
    expect(notes("timestamp")).toEqual(["a JS string holds no invalid UTF-8"]);
    expect(notes("extensions")).toEqual([]);
  });

  it("reads a packed zone beside a time in it", () => {
    const zone = "C70509546F6B796F";
    const time = "C70908000000A5546F6B796F";
    const count = (bytes: string): number =>
      boundariesOf({ surface: "extensions", spec: { t: "packed", bytes } }).length;
    expect(count(`92${zone}${time}`)).toBe(1);
    expect(count(zone)).toBe(0);
    expect(count(time)).toBe(0);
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
