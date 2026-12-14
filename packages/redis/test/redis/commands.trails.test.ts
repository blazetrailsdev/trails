import { Commands, Distributed, PipelinedConnection, Redis } from "@blazetrails/redis";
import type { Enumerator } from "@blazetrails/ruby-compat/enumerator";
import { expect, it, describe, vi } from "vitest";

type Pipeline = ConstructorParameters<typeof PipelinedConnection>[0];
type Call = [command: unknown[], coerce: (reply: unknown) => unknown, timeout: number | null];

describe("command modules", () => {
  function record(block: (r: PipelinedConnection) => unknown): Call {
    const calls: Call[] = [];
    const pipeline = {
      callV: (...[command, coerce]: Call) => calls.push([command, coerce, null]),
      blockingCallV: (timeout: number, ...[command, coerce]: Call) =>
        calls.push([command, coerce, timeout]),
    } as unknown as Pipeline;
    block(new PipelinedConnection(pipeline));
    expect(calls).toHaveLength(1);
    return calls[0];
  }
  const command = (block: (r: PipelinedConnection) => unknown) => record(block)[0].join(" ");

  it.each<[string, (r: PipelinedConnection) => unknown]>([
    ["hsetex k FXX EX 5 FIELDS 1 a 1", (r) => r.hsetex("k", "a", 1, { fxx: true, ex: 5 })],
    ["hsetex k KEEPTTL FIELDS 2 a 1 b 2", (r) => r.hsetex("k", { a: 1, b: 2 }, { keepttl: true })],
    ["hsetex k FIELDS 0 a", (r) => r.hsetex("k", "a")],
    ["hsetex k FIELDS 1 a 1", (r) => r.hsetex("k", { a: 1 })],
    ["hsetex k FIELDS 2 a 1 b 2", (r) => r.hsetex("k", { a: [1, "b", 2] })],
    ["hexpireat k 9 NX FIELDS 2 a b", (r) => r.hexpireat("k", 9, "a", "b", { nx: true })],
    ["hpexpireat k 9 FIELDS 2 a b", (r) => r.hpexpireat("k", "9", ["a", "b"])],
    ["hexpiretime k FIELDS 1 a", (r) => r.hexpiretime("k", "a")],
    ["hpexpiretime k FIELDS 1 a", (r) => r.hpexpiretime("k", ["a"])],
    ["zmpop 2 a b MIN", (r) => r.zmpop("a", "b")],
    ["zrandmember k 2 WITHSCORES", (r) => r.zrandmember("k", 2, { withScores: true })],
    [
      "zrangestore d s 0 9 BYSCORE REV LIMIT 0 2",
      (r) => r.zrangestore("d", "s", 0, 9, { byScore: true, rev: true, limit: [0, 2] }),
    ],
    ["zintercard 2 a b LIMIT 3", (r) => r.zintercard(["a", "b"], { limit: 3 })],
    ["sdiffcard 2 a b LIMIT 0", (r) => r.sdiffcard("a", "b", { limit: 0 })],
    ["sunioncard 2 a b APPROX", (r) => r.sunioncard("a", "b", { approx: true })],
    ["sexpire k 5 GT MEMBERS 1 a", (r) => r.sexpire("k", 5, "a", { gt: true })],
    ["spexpire k 5 MEMBERS 1 a", (r) => r.spexpire("k", 5, "a")],
    ["sexpireat k 5 MEMBERS 1 a", (r) => r.sexpireat("k", 5, "a")],
    ["spexpireat k 5 MEMBERS 1 a", (r) => r.spexpireat("k", 5, "a")],
    ["sttl k MEMBERS 2 a b", (r) => r.sttl("k", "a", "b")],
    ["spttl k MEMBERS 1 a", (r) => r.spttl("k", "a")],
    ["sexpiretime k MEMBERS 1 a", (r) => r.sexpiretime("k", "a")],
    ["spexpiretime k MEMBERS 1 a", (r) => r.spexpiretime("k", "a")],
    ["spersist k MEMBERS 1 a", (r) => r.spersist("k", "a")],
    ["saddex k MNX PX 7 MEMBERS 2 a b", (r) => r.saddex("k", ["a", "b"], { mnx: true, px: 7 })],
  ])("sends %s", (expected, block) => {
    expect(command(block)).toBe(expected);
  });

  it("waits for the timeout of bzmpop", () => {
    const pop = record((r) => r.bzmpop(1, "a", { modifier: "MAX", count: 2 }));
    expect([pop[0].join(" "), pop[2]]).toEqual(["bzmpop 1 1 a MAX COUNT 2", 1]);
  });

  it("floatifies the pairs zmpop answers", () => {
    const coerce = record((r) => r.zmpop("a"))[1];
    expect(coerce(["a", [["m", "1.5"]]])).toEqual(["a", [["m", 1.5]]]);
    expect(coerce(null)).toBeNull();
  });

  it("raises for options that exclude each other", () => {
    const r = new PipelinedConnection({} as Pipeline);
    expect(() => r.hsetex("k", "a", 1, { fnx: true, fxx: true })).toThrow(/mutually exclusive/);
    expect(() => r.saddex("k", "a", { ex: 1, keepttl: true })).toThrow(/mutually exclusive/);
    expect(() => r.sexpire("k", 1, "a", { nx: true, xx: true })).toThrow(/only one of/);
    expect(() => r.zrandmember("k", null, { withScores: true })).toThrow(
      "count argument must be specified",
    );
  });

  it("yields each pair zscan_each pages through", async () => {
    const zscan = vi
      .fn()
      .mockResolvedValueOnce(["7", [["a", 1]]])
      .mockResolvedValueOnce(["0", [["b", 2]]]);
    const r = new Redis();
    r.zscan = zscan;
    const pairs: unknown[] = [];
    await r.zscanEach("k", {}, (pair) => pairs.push(pair));
    expect(pairs).toEqual([
      ["a", 1],
      ["b", 2],
    ]);
    expect(zscan.mock.calls.map(([, cursor]) => cursor)).toEqual([0, "7"]);

    zscan.mockResolvedValueOnce(["0", [["c", 3]]]);
    expect(await (r.zscanEach("k") as Enumerator).toA()).toEqual([["c", 3]]);
  });

  it("sends an undefined method as its Ruby name", () => {
    const unknown = (r: PipelinedConnection) =>
      (r as unknown as Record<string, (arg: string) => unknown>).unknownCommand("a");
    expect(command(unknown)).toBe("unknown_command a");
  });

  it("answers no method for the names JS probes", () => {
    const r = new Redis() as unknown as Record<string, unknown>;
    expect([r.then, r.toJSON, r._missing, "unknownCommand" in r]).toEqual([
      undefined,
      undefined,
      undefined,
      false,
    ]);
    expect(Commands).not.toHaveProperty("unknownCommand");
  });

  it("raises CannotDistribute for keys on different nodes", () => {
    const r = new Distributed(["redis://127.0.0.1:1/0", "redis://127.0.0.1:2/0"]);
    for (const block of [
      () => r.zmpop("a", "b"),
      () => r.zintercard("a", "b", { limit: 1 }),
      () => r.zrangestore("a", "b", 0, 1),
    ])
      expect(block).toThrow(Distributed.CannotDistribute);
  });
});
