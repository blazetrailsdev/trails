import { unpack } from "@blazetrails/ruby-compat/array";
import type { Redis } from "@blazetrails/redis";
import type {} from "@blazetrails/vitest-matchers";
import { pack } from "@blazetrails/ruby-compat/array";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { CommandError } from "@blazetrails/redis";
import { type Generic } from "../helper.js";
import { expect, it } from "vitest";

export function VectorSets(t: Generic): void {
  const r = () => t.r as Redis;
  async function addVsimFixture() {
    expect(await r().vadd("foo", [1.0, 0.0, 0.0], "a", { attributes: { n: 1 } })).toBe(true);
    expect(await r().vadd("foo", [0.9, 0.1, 0.0], "b")).toBe(true);
    return expect(await r().vadd("foo", [0.0, 1.0, 0.0], "c", { attributes: { n: 3 } })).toBe(true);
  }

  it("vadd", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "element")).toBe(true);
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "element")).toBe(false);
    }));

  it("vadd with fp32 blob", () =>
    t.targetVersion("8.0", async () => {
      const blob = pack([0.1, 1.2, 0.5], "e*");
      expect(await r().vadd("foo", blob, "element")).toBe(true);
      expect(await r().vadd("foo", blob, "element")).toBe(false);
    }));

  it("vadd with reduce", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vadd("foo", [0.1, 1.2, 0.5, 0.8], "element", { reduce: 2 })).toBe(true);
    }));

  it("vadd with quantization", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "element", { quantization: "noquant" })).toBe(
        true,
      );
      expect(await r().vadd("bar", [0.1, 1.2, 0.5], "element", { quantization: "q8" })).toBe(true);
      expect(await r().vadd("baz", [0.1, 1.2, 0.5], "element", { quantization: "bin" })).toBe(true);
    }));

  it("vadd with unknown quantization", async () => {
    await expect(async () => {
      await r().vadd("foo", [0.1, 1.2, 0.5], "element", { quantization: "int4" });
    }).rejects.toThrow(ArgumentError);
  });

  it("vadd with cas ef and m", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "element", { cas: true, ef: 300, m: 32 })).toBe(
        true,
      );
    }));

  it("vcard", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "element-1")).toBe(true);
      expect(await r().vcard("foo")).toBe(1);
      expect(await r().vadd("foo", [0.3, 0.4, 0.5], "element-2")).toBe(true);
      expect(await r().vcard("foo")).toBe(2);
    }));

  it("vcard with missing key", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vcard("missing")).toBe(0);
    }));

  it("vdim", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "element")).toBe(true);
      expect(await r().vdim("foo")).toBe(3);
    }));

  it("vdim with reduce", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vadd("foo", [0.1, 1.2, 0.5, 0.8], "element", { reduce: 2 })).toBe(true);
      expect(await r().vdim("foo")).toBe(2);
    }));

  it("vdim with missing key", () =>
    t.targetVersion("8.0", async () => {
      await expect(async () => {
        await r().vdim("missing");
      }).rejects.toThrow(CommandError);
    }));

  it("vemb", () =>
    t.targetVersion("8.0", async () => {
      const values = [0.1, 1.2, 0.5];
      expect(await r().vadd("foo", values, "element")).toBe(true);

      const vector = (await r().vemb("foo", "element")) as number[];
      expect(vector.length).toBe(3);
      for (const [i, actual] of vector.entries()) {
        const expected = values[i];
        expect(actual).toBeTypeOf("number");
        expect(actual).toBeWithinDelta(expected, 0.05);
      }
    }));

  it("vemb with noquant", () =>
    t.targetVersion("8.0", async () => {
      const values = [0.1, 1.2, 0.5];
      expect(await r().vadd("foo", values, "element", { quantization: "noquant" })).toBe(true);

      const vector = (await r().vemb("foo", "element")) as number[];
      for (const [i, actual] of vector.entries()) {
        const expected = values[i];
        expect(actual).toBeWithinDelta(expected, 0.001);
      }
    }));

  it("vemb with missing element or key", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "element")).toBe(true);
      expect(await r().vemb("foo", "missing")).toBeNull();
      expect(await r().vemb("missing", "element")).toBeNull();
    }));

  it("vemb raw", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "element")).toBe(true);

      const reply = (await r().vemb("foo", "element", { raw: true })) as {
        quantization: string;
        raw: string | Uint8Array;
        l2: number;
        range?: number;
      };
      expect(reply["quantization"]).toBe("int8");
      expect(reply["raw"]).toBeTypeOf("string");
      expect(reply["l2"]).toBeTypeOf("number");
      expect(reply["range"]).toBeTypeOf("number");
    }));

  it("vemb raw with noquant", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "element", { quantization: "noquant" })).toBe(
        true,
      );

      const reply = (await r().vemb("foo", "element", { raw: true })) as {
        quantization: string;
        raw: string | Uint8Array;
        l2: number;
        range?: number;
      };
      expect(reply["quantization"]).toBe("f32");
      expect(Object.hasOwn(reply, "range")).toBeFalsy();

      const normalized = unpack(reply["raw"], "e*") as number[];
      expect(normalized.length).toBe(3);
      for (const [i, actual] of normalized.entries()) {
        const expected = [0.1, 1.2, 0.5][i];
        expect(actual).toBeWithinDelta(expected / reply["l2"], 0.001);
      }
    }));

  it("vgetattr", () =>
    t.targetVersion("8.0", async () => {
      const attributes = { size: "large", price: 18.99 };
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "element", { attributes: attributes })).toBe(
        true,
      );
      expect(await r().vgetattr("foo", "element")).toEqual(attributes);
    }));

  it("vgetattr raw", () =>
    t.targetVersion("8.0", async () => {
      const attributes = { size: "large" };
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "element", { attributes: attributes })).toBe(
        true,
      );

      const reply = await r().vgetattr("foo", "element", { raw: true });
      expect(reply).toBeTypeOf("string");
      expect(JSON.parse(reply as string)).toEqual(attributes);
    }));

  it("vgetattr with no attributes", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "element")).toBe(true);
      expect(await r().vgetattr("foo", "element")).toBeNull();
    }));

  it("vgetattr with missing element or key", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "element")).toBe(true);
      expect(await r().vgetattr("foo", "missing")).toBeNull();
      expect(await r().vgetattr("missing", "element")).toBeNull();
    }));

  it("vinfo", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "element")).toBe(true);

      const info = await r().vinfo("foo");
      expect(info).toBeTypeOf("object");
      expect(info!["quant-type"]).toBe("int8");
      expect(info!["vector-dim"]).toBe(3);
      expect(info!["size"]).toBe(1);
    }));

  it("vinfo with noquant", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "element", { quantization: "noquant" })).toBe(
        true,
      );
      expect((await r().vinfo("foo"))!["quant-type"]).toBe("f32");
    }));

  it("vinfo with missing key", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vinfo("missing")).toBeNull();
    }));

  it("vismember", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "element")).toBe(true);
      expect(await r().vismember("foo", "element")).toBe(true);
      expect(await r().vismember("foo", "missing")).toBe(false);
    }));

  it("vismember with missing key", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vismember("missing", "element")).toBe(false);
    }));

  it("vlinks", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "elem-1")).toBe(true);
      expect(await r().vadd("foo", [0.2, 1.1, 0.4], "elem-2")).toBe(true);
      expect(await r().vadd("foo", [0.3, 1.0, 0.3], "elem-3")).toBe(true);

      const layers = (await r().vlinks("foo", "elem-1")) as string[][];
      expect(layers).toBeInstanceOf(Array);
      for (const layer of layers) {
        expect(layer).toBeInstanceOf(Array);
      }

      expect([...new Set(layers.flat(Infinity))].sort()).toEqual(["elem-2", "elem-3"]);
    }));

  it("vlinks with scores", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "elem-1")).toBe(true);
      expect(await r().vadd("foo", [0.2, 1.1, 0.4], "elem-2")).toBe(true);
      expect(await r().vadd("foo", [0.3, 1.0, 0.3], "elem-3")).toBe(true);

      const layers = (await r().vlinks("foo", "elem-1", { withScores: true })) as Record<
        string,
        number
      >[];
      for (const layer of layers) {
        expect(layer).toBeTypeOf("object");
      }
      const neighbors = Object.assign({}, ...layers) as Record<string, number>;
      expect(Object.keys(neighbors).sort()).toEqual(["elem-2", "elem-3"]);
      for (const score of Object.values(neighbors)) expect(score).toBeTypeOf("number");
    }));

  it("vlinks with missing element or key", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "element")).toBe(true);
      expect(await r().vlinks("foo", "missing")).toBeNull();
      expect(await r().vlinks("missing", "element")).toBeNull();
    }));

  it("vrandmember", () =>
    t.targetVersion("8.0", async () => {
      const elements = ["elem-1", "elem-2", "elem-3"];
      for (const [i, element] of elements.entries()) {
        expect(await r().vadd("foo", [i, 1.0, 0.5], element)).toBe(true);
      }

      expect(elements).toContainEqual(await r().vrandmember("foo"));
    }));

  it("vrandmember with positive count", () =>
    t.targetVersion("8.0", async () => {
      const elements = ["elem-1", "elem-2", "elem-3"];
      for (const [i, element] of elements.entries()) {
        expect(await r().vadd("foo", [i, 1.0, 0.5], element)).toBe(true);
      }

      const sample = (await r().vrandmember("foo", 2)) as string[];
      expect(sample.length).toBe(2);
      expect(sample).toEqual([...new Set(sample)]);
      for (const element of sample) {
        expect(elements).toContainEqual(element);
      }

      expect(((await r().vrandmember("foo", 10)) as string[]).sort()).toEqual(elements);
    }));

  it("vrandmember with negative count", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "element")).toBe(true);

      const sample = await r().vrandmember("foo", -5);
      expect(sample).toEqual(Array(5).fill("element"));
    }));

  it("vrandmember with missing key", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vrandmember("missing")).toBeNull();
      expect(await r().vrandmember("missing", 3)).toEqual([]);
    }));

  it("vrange", () =>
    t.targetVersion("8.4", async () => {
      for (const [i, element] of ["elem-1", "elem-2", "elem-3"].entries()) {
        expect(await r().vadd("foo", [i, 1.0, 0.5], element)).toBe(true);
      }

      expect(await r().vrange("foo", "-", "+")).toEqual(["elem-1", "elem-2", "elem-3"]);
      expect(await r().vrange("foo", "-", "+", -1)).toEqual(["elem-1", "elem-2", "elem-3"]);
    }));

  it("vrange with boundaries", () =>
    t.targetVersion("8.4", async () => {
      for (const [i, element] of ["elem-1", "elem-2", "elem-3"].entries()) {
        expect(await r().vadd("foo", [i, 1.0, 0.5], element)).toBe(true);
      }

      expect(await r().vrange("foo", "[elem-2", "+")).toEqual(["elem-2", "elem-3"]);
      expect(await r().vrange("foo", "(elem-2", "+")).toEqual(["elem-3"]);
      expect(await r().vrange("foo", "-", "(elem-3")).toEqual(["elem-1", "elem-2"]);
    }));

  it("vrange with count iteration", () =>
    t.targetVersion("8.4", async () => {
      for (const [i, element] of ["elem-1", "elem-2", "elem-3"].entries()) {
        expect(await r().vadd("foo", [i, 1.0, 0.5], element)).toBe(true);
      }

      const page = await r().vrange("foo", "-", "+", 2);
      expect(page).toEqual(["elem-1", "elem-2"]);
      expect(await r().vrange("foo", `(${page.at(-1)}`, "+", 2)).toEqual(["elem-3"]);
    }));

  it("vrange with missing key", () =>
    t.targetVersion("8.4", async () => {
      expect(await r().vrange("missing", "-", "+")).toEqual([]);
    }));

  it("vrem", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "elem-1")).toBe(true);
      expect(await r().vadd("foo", [0.2, 1.1, 0.4], "elem-2")).toBe(true);

      expect(await r().vrem("foo", "elem-1")).toBe(true);
      expect(await r().vismember("foo", "elem-1")).toBe(false);
      expect(await r().vcard("foo")).toBe(1);
      expect(await r().vrem("foo", "elem-1")).toBe(false);
    }));

  it("vrem with missing element or key", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "element")).toBe(true);
      expect(await r().vrem("foo", "missing")).toBe(false);
      expect(await r().vrem("missing", "element")).toBe(false);
    }));

  it("vrem last element deletes the key", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "element")).toBe(true);
      expect(await r().vrem("foo", "element")).toBe(true);
      expect(await r().vcard("foo")).toBe(0);
      expect(await r().isExists("foo")).toBe(false);
    }));

  it("vsetattr", () =>
    t.targetVersion("8.0", async () => {
      const attributes = { type: "fruit", color: "red" };
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "element")).toBe(true);
      expect(await r().vsetattr("foo", "element", attributes)).toBe(true);
      expect(await r().vgetattr("foo", "element")).toEqual(attributes);
    }));

  it("vsetattr overwrites existing attributes", () =>
    t.targetVersion("8.0", async () => {
      expect(
        await r().vadd("foo", [0.1, 1.2, 0.5], "element", { attributes: { size: "large" } }),
      ).toBe(true);
      expect(await r().vsetattr("foo", "element", { size: "small" })).toBe(true);
      expect(await r().vgetattr("foo", "element")).toEqual({ size: "small" });
    }));

  it("vsetattr with json string", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "element")).toBe(true);
      expect(await r().vsetattr("foo", "element", '{"size": "large"}')).toBe(true);
      expect(await r().vgetattr("foo", "element")).toEqual({ size: "large" });
    }));

  it("vsetattr deletes attributes", () =>
    t.targetVersion("8.0", async () => {
      expect(
        await r().vadd("foo", [0.1, 1.2, 0.5], "element", { attributes: { size: "large" } }),
      ).toBe(true);
      expect(await r().vsetattr("foo", "element", null)).toBe(true);
      expect(await r().vgetattr("foo", "element")).toBeNull();

      expect(await r().vsetattr("foo", "element", { size: "small" })).toBe(true);
      expect(await r().vsetattr("foo", "element", "")).toBe(true);
      expect(await r().vgetattr("foo", "element")).toBeNull();
    }));

  it("vsetattr with missing element or key", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vadd("foo", [0.1, 1.2, 0.5], "element")).toBe(true);
      expect(await r().vsetattr("foo", "missing", { a: 1 })).toBe(false);
      expect(await r().vsetattr("missing", "element", { a: 1 })).toBe(false);
    }));

  it("vsim", () =>
    t.targetVersion("8.0", async () => {
      await addVsimFixture();
      expect(await r().vsim("foo", { element: "a" })).toEqual(["a", "b", "c"]);
      expect(await r().vsim("foo", { vector: [1.0, 0.0, 0.0] })).toEqual(["a", "b", "c"]);
      expect(await r().vsim("foo", { vector: pack([1.0, 0.0, 0.0], "e*") })).toEqual([
        "a",
        "b",
        "c",
      ]);
    }));

  it("vsim with scores", () =>
    t.targetVersion("8.0", async () => {
      await addVsimFixture();

      const scores = (await r().vsim("foo", { element: "a", withScores: true })) as Record<
        string,
        number
      >;
      expect(Object.keys(scores)).toEqual(["a", "b", "c"]);
      expect(scores["a"]).toBeWithinDelta(1.0, 0.001);
      for (const score of Object.values(scores)) expect(score).toBeTypeOf("number");
    }));

  it("vsim with scores and attribs", () =>
    t.targetVersion("8.0.3", async () => {
      await addVsimFixture();

      const results = (await r().vsim("foo", {
        element: "a",
        withScores: true,
        withAttribs: true,
      })) as Record<string, [number, unknown]>;
      expect(Object.keys(results)).toEqual(["a", "b", "c"]);
      const [score, attribs] = results["a"];
      expect(score).toBeWithinDelta(1.0, 0.001);
      expect(attribs).toEqual({ n: 1 });
      expect(results["b"][1]).toBeNull();

      const rawResults = (await r().vsim("foo", {
        element: "a",
        withScores: true,
        withAttribs: true,
        raw: true,
      })) as Record<string, [number, string | null]>;
      expect(JSON.parse(rawResults["a"][1]!)).toEqual({ n: 1 });
      expect(rawResults["b"][1]).toBeNull();
    }));

  it("vsim with attribs", () =>
    t.targetVersion("8.0.3", async () => {
      await addVsimFixture();

      const results = (await r().vsim("foo", { element: "a", withAttribs: true })) as Record<
        string,
        unknown
      >;
      expect(results["a"]).toEqual({ n: 1 });
      expect(results["b"]).toBeNull();
      expect(results["c"]).toEqual({ n: 3 });

      const rawResults = (await r().vsim("foo", {
        element: "a",
        withAttribs: true,
        raw: true,
      })) as Record<string, string | null>;
      expect(JSON.parse(rawResults["a"]!)).toEqual({ n: 1 });
      expect(rawResults["b"]).toBeNull();
    }));

  it("vsim with options", () =>
    t.targetVersion("8.0", async () => {
      await addVsimFixture();
      expect(await r().vsim("foo", { element: "a", count: 2 })).toEqual(["a", "b"]);
      expect(await r().vsim("foo", { element: "a", truth: true, nothread: true, ef: 300 })).toEqual(
        ["a", "b", "c"],
      );

      expect(await r().vsim("foo", { element: "a", epsilon: 0.4 })).toEqual(["a", "b"]);
    }));

  it("vsim with filter", () =>
    t.targetVersion("8.0", async () => {
      await addVsimFixture();
      expect(await r().vsim("foo", { element: "a", filter: ".n == 3" })).toEqual(["c"]);
      expect(await r().vsim("foo", { element: "a", filter: ".n >= 1", filterEf: 100 })).toEqual([
        "a",
        "c",
      ]);
    }));

  it("vsim requires exactly one query form", async () => {
    await expect(async () => {
      await r().vsim("foo");
    }).rejects.toThrow(ArgumentError);
    await expect(async () => {
      await r().vsim("foo", { vector: [1.0], element: "a" });
    }).rejects.toThrow(ArgumentError);
  });

  it("vsim with missing key", () =>
    t.targetVersion("8.0", async () => {
      expect(await r().vsim("missing", { vector: [1.0, 0.0, 0.0] })).toEqual([]);
      expect(await r().vsim("missing", { vector: [1.0, 0.0, 0.0], withScores: true })).toEqual({});
    }));

  it("vadd with attributes", () =>
    t.targetVersion("8.0", async () => {
      expect(
        await r().vadd("foo", [0.1, 1.2, 0.5], "element", { attributes: { size: "large" } }),
      ).toBe(true);
      expect(
        await r().vadd("bar", [0.1, 1.2, 0.5], "element", { attributes: '{"size": "small"}' }),
      ).toBe(true);
    }));
}
