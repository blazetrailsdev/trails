import { Redis } from "@blazetrails/redis";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Modules } from "../helper.js";
import { Json } from "../lint/json.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe.runIf(process.env.REDIS_URL)("TestCommandsOnJson", () => {
  const t = new Modules();
  const r = () => t.r;
  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  Json(t);
  it("get in pipeline returns parsed object", async () => {
    await r().jsonSet("doc", "$", { a: 1 });

    const result = await r().pipelined((pipe) => pipe.jsonGet("doc"));

    expect(result[0]).toEqual({ a: 1 });
  });

  it("set with nx in pipeline resolves to boolean", async () => {
    const result = await r().pipelined((pipe) => pipe.jsonSet("doc", "$", { a: 1 }, { nx: true }));

    expect(result[0]).toBe(true);
  });

  it("mset sets multiple documents", async () => {
    expect(await r().jsonMset("doc1", "$", { a: 1 }, "doc2", "$", { b: 2 })).toBe("OK");
    expect(await r().jsonGet("doc1")).toEqual({ a: 1 });
    expect(await r().jsonGet("doc2")).toEqual({ b: 2 });
  });

  it("mset updates a nested path", async () => {
    await r().jsonSet("doc", "$", { f: { a: 1 } });

    expect(await r().jsonMset("doc", "$.f.a", 3)).toBe("OK");
    expect(await r().jsonGet("doc")).toEqual({ f: { a: 3 } });
  });

  it("mset with raw values", async () => {
    expect(await r().jsonMset("doc1", "$", '{"a":1}', "doc2", "$", '{"b":2}', { raw: true })).toBe(
      "OK",
    );
    expect(await r().jsonGet("doc1")).toEqual({ a: 1 });
    expect(await r().jsonGet("doc2")).toEqual({ b: 2 });
  });

  it("mset with incomplete triplet raises", async () => {
    await expect(async () => {
      await r().jsonMset("doc1", "$");
    }).rejects.toThrow(ArgumentError);
  });

  it("arrpop in pipeline returns parsed value", async () => {
    await r().jsonSet("doc", "$", { c: [1, 2, 3] });

    const result = await r().pipelined((pipe) => pipe.jsonArrpop("doc", "$.c"));

    expect(result[0]).toEqual([3]);
  });

  it("numincrby reshape is protocol compatible", async () => {
    const norm = Redis.Commands.Json.NumincrbyNormalize;

    expect(norm("[3,4]", true)).toEqual([3, 4]);
    expect(norm([3, 4], true)).toEqual([3, 4]);
    expect(norm("3", false)).toBe(3);
    expect(norm([3], false)).toBe(3);
    expect(norm("[null,4]", true)).toEqual([null, 4]);
    expect(norm(null, true)).toBeNull();

    expect(norm("7", false)).toBe(7);
    expect(norm([null, 4, 7, null], false)).toBe(7);
  });

  it("type reshape is protocol compatible", async () => {
    const norm = Redis.Commands.Json.TypeNormalize;

    expect(norm(["integer"], true)).toEqual(["integer"]);
    expect(norm([["integer"]], true)).toEqual(["integer"]);
    expect(norm(["integer", "boolean"], true)).toEqual(["integer", "boolean"]);
    expect(norm([["integer"], ["boolean"]], true)).toEqual(["integer", "boolean"]);
    expect(norm("string", false)).toBe("string");
    expect(norm(["string"], false)).toBe("string");
    expect(norm(null, true)).toBeNull();
  });
});
