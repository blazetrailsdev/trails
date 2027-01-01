import {
  Commands,
  Distributed,
  PipelinedConnection,
  Redis,
  Subscription,
} from "@blazetrails/redis";
import { ParseError } from "@blazetrails/redis/keyspace-notifications.js";
import { Reducers } from "@blazetrails/redis/commands/modules/search/aggregation.js";
import { HybridPostProcessingConfig } from "@blazetrails/redis/commands/modules/search/hybrid.js";
import { Query } from "@blazetrails/redis/commands/modules/search/query.js";
import { ResultParser } from "@blazetrails/redis/commands/modules/search/result.js";
import * as Channels from "@blazetrails/redis/keyspace-notifications/channels.js";
import { Manager } from "@blazetrails/redis/keyspace-notifications/manager.js";
import { Notification } from "@blazetrails/redis/keyspace-notifications/notification.js";
import * as Parser from "@blazetrails/redis/keyspace-notifications/parser.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import type { Enumerator } from "@blazetrails/ruby-compat/enumerator";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { LocalJumpError } from "@blazetrails/ruby-compat/local-jump-error";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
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
    ["zmove a b MIN", (r) => r.zmove("a", "b")],
    ["zmove a b MAX COUNT 2", (r) => r.zmove("a", "b", { modifier: "MAX", count: 2 })],
    ["zmove a b BYSCORE 1 (3", (r) => r.zmove("a", "b", { byscore: [1, "(3"] })],
    ["zmovemember a b MEMBERS 1 m", (r) => r.zmovemember("a", "b", "m")],
    ["zmovemember a b NX MEMBERS 2 m n", (r) => r.zmovemember("a", "b", ["m", "n"], { nx: true })],
    ["zrandmember k 2 WITHSCORES", (r) => r.zrandmember("k", 2, { withScores: true })],
    [
      "zrangestore d s 0 9 BYSCORE REV LIMIT 0 2",
      (r) => r.zrangestore("d", "s", 0, 9, { byScore: true, rev: true, limit: [0, 2] }),
    ],
    ["zintercard 2 a b LIMIT 3", (r) => r.zintercard(["a", "b"], { limit: 3 })],
    ["zinter 2 a b WITHSCORES", (r) => r.zinter("a", "b", { withScores: true })],
    ["zinter 2 a b", (r) => r.zinter(["a", "b"])],
    [
      "zunion 2 a b WEIGHTS 2 1 AGGREGATE max",
      (r) => r.zunion("a", "b", { weights: [2, 1], aggregate: "max" }),
    ],
    ["zunion 2 a b WITHSCORES", (r) => r.zunion(["a", "b"], { withScores: true })],
    ["zdiff 2 a b WITHSCORES", (r) => r.zdiff("a", "b", { withScores: true })],
    ["zdiff 2 a b", (r) => r.zdiff(["a", "b"])],
    ["sintercard 2 a b LIMIT 1", (r) => r.sintercard("a", "b", { limit: 1 })],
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
    ["setbit k 7 1", (r) => r.setbit("k", 7, 1)],
    ["getbit k 7", (r) => r.getbit("k", 7)],
    ["bitcount k 0 -1", (r) => r.bitcount("k")],
    ["bitcount k 1 5 BIT", (r) => r.bitcount("k", 1, 5, { scale: "BIT" })],
    ["bitop and d a b", (r) => r.bitop("and", "d", ["a", "b"])],
    ["bitpos k 1 2 BYTE", (r) => r.bitpos("k", 1, 2, null, { scale: "BYTE" })],
    [
      "bitrangeintarray k 24 31 bit LIMIT 2 ZEROS",
      (r) => r.bitrangeintarray("k", 24, 31, { scale: "bit", limit: 2, zeros: true }),
    ],
    ["bless GET k", (r) => r.blessGet("k")],
    ["bless SCAN 17 NO-EVICT COUNT 100", (r) => r.blessScan(17, "NO-EVICT", { count: 100 })],
    ["cluster slots", (r) => r.cluster("slots")],
    ["asking", (r) => r.asking()],
    ["geoadd k NX CH 13 38 p", (r) => r.geoadd("k", 13, 38, "p", { nx: true, ch: true })],
    ["geohash k p", (r) => r.geohash("k", "p")],
    ["geopos k p", (r) => r.geopos("k", "p")],
    ["geodist k a b m", (r) => r.geodist("k", "a", "b")],
    [
      "georadius k 15 37 200 km asc COUNT 3 ANY WITHDIST",
      (r) =>
        r.georadius("k", 15, 37, 200, "km", {
          sort: "asc",
          count: 3,
          countAny: true,
          options: "WITHDIST",
        }),
    ],
    ["georadiusbymember k p 100 km", (r) => r.georadiusbymember("k", "p", 100, "km")],
    [
      "geosearch k FROMLONLAT 15 37 BYRADIUS 200 km asc WITHCOORD WITHDIST",
      (r) =>
        r.geosearch("k", {
          fromlonlat: [15, 37],
          byradius: [200, "km"],
          sort: "asc",
          withcoord: true,
          withdist: true,
        }),
    ],
    [
      "geosearchstore d s FROMMEMBER p BYBOX 400 400 km COUNT 3 STOREDIST",
      (r) =>
        r.geosearchstore("d", "s", {
          frommember: "p",
          bybox: [400, 400, "km"],
          count: 3,
          storedist: true,
        }),
    ],
    ["pfadd k a", (r) => r.pfadd("k", "a")],
    ["pfcount a b", (r) => r.pfcount(["a", "b"])],
    ["pfmerge d a b", (r) => r.pfmerge("d", "a", "b")],
    ["arset k 3 a b", (r) => r.arset("k", "3", "a", "b")],
    ["arget k 3", (r) => r.arget("k", 3)],
    ["armset k 1 a 2 b", (r) => r.armset("k", { 1: "a", 2: "b" })],
    ["armset k 1 a", (r) => r.armset("k", [1, "a"])],
    [
      "armset k 1 a 2 b",
      (r) =>
        r.armset(
          "k",
          new Map<unknown, unknown>([
            [1, "a"],
            [2, "b"],
          ]),
        ),
    ],
    ["armset k 3 c", (r) => r.armset("k", new Hash<unknown, unknown>().set(3, "c"))],
    ["armget k 1 2", (r) => r.armget("k", [1, "2"])],
    ["argetrange k 0 9", (r) => r.argetrange("k", 0, 9)],
    ["arlen k", (r) => r.arlen("k")],
    ["arcount k", (r) => r.arcount("k")],
    ["ardel k 1 2", (r) => r.ardel("k", 1, 2)],
    ["ardelrange k 0 3", (r) => r.ardelrange("k", [0, 3])],
    ["arinsert k a b", (r) => r.arinsert("k", "a", "b")],
    ["arseek k 4", (r) => r.arseek("k", 4)],
    ["arnext k", (r) => r.arnext("k")],
    ["arlastitems k 2 REV", (r) => r.arlastitems("k", 2, { rev: true })],
    ["arring k 5 a", (r) => r.arring("k", 5, "a")],
    ["arscan k 0 9 LIMIT 2", (r) => r.arscan("k", 0, 9, { limit: 2 })],
    [
      "argrep k - + EXACT a EXACT b GLOB c* OR LIMIT 1 WITHVALUES NOCASE",
      (r) =>
        r.argrep("k", "-", "+", {
          exact: ["a", "b"],
          glob: "c*",
          logic: "or",
          limit: 1,
          withValues: true,
          nocase: true,
        }),
    ],
    ["arop k 0 9 MATCH a", (r) => r.arop("k", 0, 9, "match", { value: "a" })],
    ["arinfo k FULL", (r) => r.arinfo("k", { full: true })],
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

  it("raises for invalid zmove and zmovemember arguments", () => {
    const r = new PipelinedConnection({} as Pipeline);
    expect(() => r.zmove("a", "b", { modifier: "MIN", byscore: [1, 2] })).toThrow(
      "Pick either modifier or byscore",
    );
    expect(() => r.zmove("a", "b", { modifier: "MID" })).toThrow("Pick either MIN or MAX");
    expect(() => r.zmovemember("a", "b", "m", { nx: true, xx: true })).toThrow(
      "Pick either NX or XX",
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

  it("coerces the replies of bitmaps, bless, cluster and arrays", () => {
    expect(record((r) => r.blessSet("k", "NO-EVICT"))[1](1)).toBe(true);
    expect(record((r) => r.blessClear("k", "NO-EVICT"))[1](0)).toBe(false);
    expect(record((r) => r.pfmerge("d", "a"))[1]("OK")).toBe(true);
    expect(
      record((r) => r.cluster("SLOT-STATS", "SLOTSRANGE", 0, 1))[1]([[0, ["key-count", 1]]]),
    ).toEqual([[0, { "key-count": 1 }]]);
    expect(record((r) => r.arop("k", 0, 9, "sum"))[1]("1.5")).toBe(1.5);
    expect(record((r) => r.arinfo("k"))[1](["avg-size", "2.5", "len", 3])).toEqual({
      "avg-size": 2.5,
      len: 3,
    });
  });

  it("raises for invalid geo, bitmap and array arguments", () => {
    const r = new PipelinedConnection({} as Pipeline);
    expect(() => r.bitpos("k", 1, null, 3)).toThrow(
      "stop parameter specified without start parameter",
    );
    expect(() => r.geoadd("k", 1, 2, "p", { nx: true, xx: true })).toThrow(
      "can't supply both nx and xx",
    );
    expect(() => r.armset("k", 1)).toThrow("wrong number of arguments");
    expect(() => r.ardelrange("k", 1)).toThrow("ranges must be given as start/stop pairs");
    expect(() => r.argrep("k", 0, 1, { logic: "xor" })).toThrow("logic must be :and or :or");
    expect(() => r.arop("k", 0, 1, "match")).toThrow("value is required for the MATCH operation");
  });

  it("yields each key bless_scan_each pages through", async () => {
    const blessScan = vi
      .fn()
      .mockResolvedValueOnce(["7", ["a"]])
      .mockResolvedValueOnce(["0", ["b"]]);
    const r = new Redis();
    r.blessScan = blessScan;
    const keys: unknown[] = [];
    await r.blessScanEach("NO-EVICT", {}, (key) => keys.push(key));
    expect(keys).toEqual(["a", "b"]);
    expect(blessScan.mock.calls.map(([cursor]) => cursor)).toEqual([0, "7"]);

    blessScan.mockResolvedValueOnce(["0", ["c"]]);
    expect(await (r.blessScanEach("NO-EVICT") as Enumerator).toA()).toEqual(["c"]);
  });

  it("builds a keyspace notification manager on a duplicated client", () => {
    const r = new Redis();
    const manager = r.keyspaceNotifications({ reconnectAttempts: 2 });
    expect(manager._redis).not.toBe(r);
    expect(manager._reconnectAttempts).toEqual([0, 0]);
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

  it("raises CannotDistribute for keys on different nodes", async () => {
    const r = await Distributed.new(["redis://127.0.0.1:1/0", "redis://127.0.0.1:2/0"]);
    for (const block of [
      () => r.zmpop("a", "b"),
      () => r.zintercard("a", "b", { limit: 1 }),
      () => r.zrangestore("a", "b", 0, 1),
    ])
      expect(block).toThrow(Distributed.CannotDistribute);
  });

  const bogus = { bogus: 1 } as object;

  it.each<[string, (r: Redis) => unknown]>([
    ["arscan", (r) => r.arscan("k", 0, 9, bogus)],
    ["bitcount", (r) => r.bitcount("k", 0, -1, bogus)],
    ["blessScan", (r) => r.blessScan(0, "NO-EVICT", bogus)],
    ["geoadd", (r) => r.geoadd("k", 13, 38, "p", bogus)],
    ["georadius", (r) => r.georadius("k", 15, 37, 200, "km", bogus)],
    ["geosearch", (r) => r.geosearch("k", bogus)],
    ["hexpire", (r) => r.hexpire("k", 5, "a", bogus)],
    ["hsetex", (r) => r.hsetex("k", "a", 1, bogus)],
    ["copy", (r) => r.copy("a", "b", bogus)],
    ["scan", (r) => r.scan(0, bogus)],
    ["sort", (r) => r.sort("k", bogus)],
    ["blmove", (r) => r.blmove("a", "b", "LEFT", "RIGHT", bogus)],
    ["lmpop", (r) => r.lmpop("a", bogus)],
    ["shutdown", (r) => r.shutdown(bogus)],
    ["sscan", (r) => r.sscan("k", 0, bogus)],
    ["sunioncard", (r) => r.sunioncard("a", bogus)],
    ["zadd", (r) => r.zadd("k", 1, "a", bogus)],
    ["zdiffstore", (r) => r.zdiffstore("d", ["a"], bogus)],
    ["zrange", (r) => r.zrange("k", 0, -1, bogus)],
    ["zunion", (r) => r.zunion("a", bogus)],
    ["set", (r) => r.set("k", "v", bogus)],
    ["pipelined", (r) => r.pipelined(bogus, () => {})],
  ])("%s raises on an unknown keyword", async (_name, block) => {
    await expect(async () => block(new Redis({ port: 1 }))).rejects.toThrow(
      new ArgumentError("unknown keyword: :bogus"),
    );
  });

  it.each<[string, (manager: Manager) => unknown]>([
    ["keyspaceNotifications", () => new Redis({ port: 1 }).keyspaceNotifications(bogus)],
    ["Manager#initialize", () => new Manager({ redis: new Redis({ port: 1 }), ...bogus })],
    ["Manager#subscribe", (manager) => manager.subscribe("p", { ...bogus, handler: null })],
    ["Manager#subscribeKeyspace", (manager) => manager.subscribeKeyspace("k", bogus)],
    ["Manager#subscribeKeyevent", (manager) => manager.subscribeKeyevent("e", bogus)],
    ["Manager#subscribeSubkeyspace", (manager) => manager.subscribeSubkeyspace("k", bogus)],
    ["Manager#subscribeSubkeyevent", (manager) => manager.subscribeSubkeyevent("e", bogus)],
    ["Manager#subscribeSubkeyspaceitem", (m) => m.subscribeSubkeyspaceitem("k", "s", bogus)],
    ["Manager#subscribeSubkeyspaceevent", (m) => m.subscribeSubkeyspaceevent("e", "k", bogus)],
    ["Manager#close", (manager) => manager.close(bogus)],
    ["Channels.keyspace", () => Channels.keyspace("k", bogus)],
    ["Channels.keyevent", () => Channels.keyevent("e", bogus)],
    ["Channels.subkeyspace", () => Channels.subkeyspace("k", bogus)],
    ["Channels.subkeyevent", () => Channels.subkeyevent("e", bogus)],
    ["Channels.subkeyspaceitem", () => Channels.subkeyspaceitem("k", "s", bogus)],
    ["Channels.subkeyspaceevent", () => Channels.subkeyspaceevent("e", "k", bogus)],
    ["Parser.parse", () => Parser.parse("__keyspace@0__:k", "set", bogus)],
    ["ParseError#initialize", () => new ParseError("m", bogus)],
    [
      "Notification#initialize",
      () => {
        const [family, event, key, channel, payload] = ["keyspace", "set", "k", "c", "set"];
        return new Notification({ family, db: 0, event, key, channel, payload, ...bogus });
      },
    ],
  ])("keyspace notifications: %s raises on an unknown keyword", async (_name, block) => {
    const manager = new Manager({ redis: new Redis({ port: 1 }), reconnectAttempts: 0 });
    vi.spyOn(manager, "startListener").mockImplementation(() => {
      throw new Error("subscribed");
    });
    await expect(async () => block(manager)).rejects.toThrow(
      new ArgumentError("unknown keyword: :bogus"),
    );
  });

  it.each([
    ["subscribeKeyspace", "__keyspace@"],
    ["subscribeKeyevent", "__keyevent@"],
    ["subscribeSubkeyspace", "__subkeyspace@"],
    ["subscribeSubkeyevent", "__subkeyevent@"],
  ] as const)("Manager#%s binds after a skipped positional", async (name, prefix) => {
    const manager = new Manager({ redis: new Redis({ port: 1 }) });
    const subscribe = vi.spyOn(manager, "subscribe").mockResolvedValue();
    const handler = () => {};
    await manager[name]();
    await manager[name](handler);
    await manager[name]({ db: 3 });
    await manager[name]({ db: 3 }, handler);
    await manager[name]("k");
    await manager[name]("k", handler);
    await manager[name]("k", { db: 3 });
    await manager[name]("k", { db: 3 }, handler);
    await manager[name](undefined, undefined, handler);
    await manager[name](new TextEncoder().encode("k"), handler);
    expect(subscribe.mock.calls).toEqual([
      [`${prefix}0__:*`, { handler: null }],
      [`${prefix}0__:*`, { handler }],
      [`${prefix}3__:*`, { handler: null }],
      [`${prefix}3__:*`, { handler }],
      [`${prefix}0__:k`, { handler: null }],
      [`${prefix}0__:k`, { handler }],
      [`${prefix}3__:k`, { handler: null }],
      [`${prefix}3__:k`, { handler }],
      [`${prefix}0__:*`, { handler }],
      [`${prefix}0__:k`, { handler }],
    ]);
    expect(() => manager[name](bogus, handler)).toThrow(
      new ArgumentError("unknown keyword: :bogus"),
    );
    expect(() => manager[name]([] as never)).toThrow(NoMethodError);
  });

  it("Manager#subscribeSubkeyspaceitem binds after a skipped positional", async () => {
    const manager = new Manager({ redis: new Redis({ port: 1 }) });
    const subscribe = vi.spyOn(manager, "subscribe").mockResolvedValue();
    const handler = () => {};
    await manager.subscribeSubkeyspaceitem("k", handler);
    await manager.subscribeSubkeyspaceitem("k", { db: 3 });
    await manager.subscribeSubkeyspaceitem("k", { db: 3 }, handler);
    await manager.subscribeSubkeyspaceitem("k", "s", handler);
    await manager.subscribeSubkeyspaceitem("k", "s", { db: 3 }, handler);
    await manager.subscribeSubkeyspaceitem("k", new TextEncoder().encode("s"), handler);
    expect(subscribe.mock.calls).toEqual([
      ["__subkeyspaceitem@0__:k\n*", { handler }],
      ["__subkeyspaceitem@3__:k\n*", { handler: null }],
      ["__subkeyspaceitem@3__:k\n*", { handler }],
      ["__subkeyspaceitem@0__:k\ns", { handler }],
      ["__subkeyspaceitem@3__:k\ns", { handler }],
      ["__subkeyspaceitem@0__:k\ns", { handler }],
    ]);
    expect(() => manager.subscribeSubkeyspaceitem("k", bogus, handler)).toThrow(
      new ArgumentError("unknown keyword: :bogus"),
    );
    expect(() => manager.subscribeSubkeyspaceitem("k", [] as never)).toThrow(NoMethodError);
  });

  it("Manager#subscribeSubkeyspaceevent binds after a skipped positional", async () => {
    const manager = new Manager({ redis: new Redis({ port: 1 }) });
    const subscribe = vi.spyOn(manager, "subscribe").mockResolvedValue();
    const handler = () => {};
    await manager.subscribeSubkeyspaceevent(handler);
    await manager.subscribeSubkeyspaceevent({ db: 3 });
    await manager.subscribeSubkeyspaceevent({ db: 3 }, handler);
    await manager.subscribeSubkeyspaceevent("e", handler);
    await manager.subscribeSubkeyspaceevent("e", { db: 3 });
    await manager.subscribeSubkeyspaceevent("e", { db: 3 }, handler);
    await manager.subscribeSubkeyspaceevent("e", "k", handler);
    await manager.subscribeSubkeyspaceevent("e", "k", { db: 3 }, handler);
    await manager.subscribeSubkeyspaceevent(new TextEncoder().encode("e"), handler);
    await manager.subscribeSubkeyspaceevent("e", new TextEncoder().encode("k"), handler);
    expect(subscribe.mock.calls).toEqual([
      ["__subkeyspaceevent@0__:*|*", { handler }],
      ["__subkeyspaceevent@3__:*|*", { handler: null }],
      ["__subkeyspaceevent@3__:*|*", { handler }],
      ["__subkeyspaceevent@0__:e|*", { handler }],
      ["__subkeyspaceevent@3__:e|*", { handler: null }],
      ["__subkeyspaceevent@3__:e|*", { handler }],
      ["__subkeyspaceevent@0__:e|k", { handler }],
      ["__subkeyspaceevent@3__:e|k", { handler }],
      ["__subkeyspaceevent@0__:e|*", { handler }],
      ["__subkeyspaceevent@0__:e|k", { handler }],
    ]);
    expect(() => manager.subscribeSubkeyspaceevent(bogus, handler)).toThrow(
      new ArgumentError("unknown keyword: :bogus"),
    );
    expect(() => manager.subscribeSubkeyspaceevent([] as never)).toThrow(NoMethodError);
    expect(() => manager.subscribeSubkeyspaceevent("e", [] as never)).toThrow(NoMethodError);
  });

  it.each(["zinterstore", "zunionstore", "zdiffstore"] as const)(
    "Distributed#%s takes splat keys or one array and forwards its options",
    async (name) => {
      const r = await Distributed.new(["redis://127.0.0.1:1/0"]);
      const store = vi.spyOn(r.nodes[0], name).mockResolvedValue(1);
      const options = { weights: [2, 1] };
      expect(await r[name]("{t}d", "{t}a", "{t}b", options)).toBe(1);
      expect(await r[name]("{t}d", ["{t}a", "{t}b"], options)).toBe(1);
      expect(await r[name]("{t}d", ["{t}a", "{t}b"])).toBe(1);
      expect(store.mock.calls).toEqual([
        ["{t}d", ["{t}a", "{t}b"], options],
        ["{t}d", ["{t}a", "{t}b"], options],
        ["{t}d", ["{t}a", "{t}b"], {}],
      ]);
    },
  );

  it.each<[string, (r: Distributed) => unknown]>([
    ["lmovem", (r) => r.lmovem("a", "b", "LEFT", "RIGHT", bogus)],
    ["sintercard", (r) => r.sintercard("a", "b", bogus)],
    ["zintercard", (r) => r.zintercard("a", "b", bogus)],
    ["zmpop", (r) => r.zmpop("a", "b", bogus)],
  ])("Distributed#%s raises on an unknown keyword", async (_name, block) => {
    const r = await Distributed.new(["redis://127.0.0.1:1/0", "redis://127.0.0.1:2/0"]);
    await expect(async () => block(r)).rejects.toThrow(
      new ArgumentError("unknown keyword: :bogus"),
    );
  });

  it.each<[string, (r: Distributed) => unknown]>([
    ["hsetex", (r) => r.hsetex("k", "a", 1, bogus)],
    ["bitcount", (r) => r.bitcount("k", 0, -1, bogus)],
    ["arinfo", (r) => r.arinfo("k", bogus)],
  ])("Distributed#%s binds its keywords before it picks a node", async (_name, block) => {
    const r = await Distributed.new(["redis://127.0.0.1:1/0"]);
    const nodeFor = vi.spyOn(r, "nodeFor");
    expect(() => block(r)).toThrow(new ArgumentError("unknown keyword: :bogus"));
    expect(nodeFor).not.toHaveBeenCalled();
  });

  it("migrate, flushall and flushdb take a positional Hash", () => {
    const options = { host: "h", port: 1, db: 0, timeout: 1, bogus: 1 };
    expect(command((r) => r.migrate("k", options))).toBe("migrate h 1 k 0 1");
    expect(command((r) => r.flushall(bogus))).toBe("flushall");
    expect(command((r) => r.flushdb(bogus))).toBe("flushdb");
  });

  it("multi in a pipeline raises without a block", async () => {
    const pipeline = new PipelinedConnection({ callV: () => {} } as unknown as Pipeline);
    await expect(pipeline.multi()).rejects.toThrow(LocalJumpError);
  });

  it.each<[string, () => unknown]>([
    ["Redis#with", () => new Redis().with()],
    ["Redis#pipelined", () => new Redis().pipelined()],
    ["PipelinedConnection#pipelined", () => new PipelinedConnection({} as Pipeline).pipelined()],
    ["Subscription#initialize", () => new Subscription()],
  ])("%s raises without a block", async (_name, block) => {
    await expect(async () => block()).rejects.toThrow(new LocalJumpError("no block given (yield)"));
  });
});

describe("ResultParser", () => {
  it("keeps a document field named __proto__", () => {
    const result = ResultParser.search([1, "d", ["__proto__", "a", "b", "c"]])!;
    expect(Object.entries(result.documents[0].attributes)).toEqual([
      ["__proto__", "a"],
      ["b", "c"],
    ]);
  });
});

describe("Reducers", () => {
  it("raises on an unknown keyword", () => {
    expect(() => Reducers.sum("@price", { alias: "total" } as object)).toThrow(ArgumentError);
  });
});

describe("command arguments", () => {
  const args = (block: (r: PipelinedConnection) => unknown) => {
    let sent: unknown[] = [];
    const callV = (command: unknown[]) => (sent = command);
    block(new PipelinedConnection({ callV } as unknown as Pipeline));
    return sent;
  };

  it("appends and inserts an object value into a JSON array", () => {
    expect(args((r) => r.jsonArrappend("doc", "$.a", { b: 1 }))).toEqual([
      "JSON.ARRAPPEND",
      "doc",
      "$.a",
      '{"b":1}',
    ]);
    expect(args((r) => r.jsonArrappend("doc", "$.a", { raw: "x" })).at(-1)).toBe('{"raw":"x"}');
    expect(args((r) => r.jsonArrappend("doc", "$.a", "2", { raw: true })).at(-1)).toBe("2");
    for (const raw of [undefined, null, false]) {
      expect(args((r) => r.jsonArrappend("doc", "$.a", 1, { raw })).slice(3)).toEqual(["1"]);
      expect(args((r) => r.jsonArrinsert("doc", "$.a", 0, 1, { raw })).slice(4)).toEqual(["1"]);
    }
    expect(args((r) => r.jsonArrinsert("doc", "$.a", 0, { b: 1 }))).toEqual([
      "JSON.ARRINSERT",
      "doc",
      "$.a",
      0,
      '{"b":1}',
    ]);
  });

  it("sends the fields of a Map entry", () => {
    expect(args((r) => r.xadd("s", new Map([["f", "v"]])))).toEqual(["xadd", "s", "*", "f", "v"]);
  });

  it.each([
    ["Map", new Map<unknown, unknown>([["f", "v"]]).set(3, "c")],
    ["Hash", new Hash<unknown, unknown>().set("f", "v").set(3, "c")],
  ])("sends the pairs of a %s to the hash and mapped_* writers", (_, pairs) => {
    const flat = ["f", "v", 3, "c"];
    expect(args((r) => r.hset("h", pairs))).toEqual(["hset", "h", ...flat]);
    expect(args((r) => r.hsetex("h", pairs))).toEqual(["hsetex", "h", "FIELDS", 2, ...flat]);
    expect(args((r) => r.mappedHmset("h", pairs))).toEqual(["hmset", "h", flat]);
    expect(args((r) => r.mappedMset(pairs))).toEqual(["mset", flat]);
    expect(args((r) => r.mappedMsetnx(pairs))).toEqual(["msetnx", flat]);
  });

  it("splits loaded fields on any whitespace run", () => {
    expect(new HybridPostProcessingConfig().load("a\tb", " c").buildArgs()).toEqual([
      "LOAD",
      3,
      "a",
      "b",
      "c",
    ]);
  });

  it("yields nothing to a collection block", () => {
    const block = vi.fn();
    new Query().or_(block);
    expect(block.mock.calls).toEqual([[]]);
  });

  it.each<[string, string, (options?: never) => unknown]>([
    ["hotkeysStart", ":metrics", (o) => args((r) => r.hotkeysStart(o))],
    ["Reducers.collect", ":fields", (o) => Reducers.collect(o)],
    ["ftHybridSearch", ":query", (o) => args((r) => r.ftHybridSearch("idx", o))],
  ])("%s raises on a missing keyword", (_name, keyword, block) => {
    expect(() => block()).toThrow(new ArgumentError(`missing keyword: ${keyword}`));
    expect(() => block({} as never)).toThrow(new ArgumentError(`missing keyword: ${keyword}`));
  });
});
