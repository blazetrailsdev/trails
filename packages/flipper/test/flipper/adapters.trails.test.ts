import { FrozenError } from "@blazetrails/ruby-compat/frozen-error";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { IOError } from "@blazetrails/ruby-compat/io-error";
import { JSON as RubyJSON } from "@blazetrails/ruby-compat/json";
import { KeyError } from "@blazetrails/ruby-compat/key-error";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Set } from "@blazetrails/ruby-compat/set";
import { describe, expect, it } from "vitest";
import type { Adapter } from "../../lib/adapter.js";
import { Failover } from "../../lib/adapters/failover.js";
import { Failsafe } from "../../lib/adapters/failsafe.js";
import { OperationLogger } from "../../lib/adapters/operation-logger.js";
import { Flipper } from "../../lib/flipper.js";
import { captureOutput } from "../support/spec-helpers.js";

const { ActorLimit, Instrumented, Memoizable, Memory, Strict, Sync, Wrapper } = Flipper.Adapters;
const { Actor, Boolean, Expression, PercentageOfTime } = Flipper.Gates;

const search = { key: "search" };
const other = { key: "other" };
const actorGate = new Actor();
const thing = (value: unknown) => ({ value });

function rescued(block: () => unknown): Error {
  try {
    block();
  } catch (error) {
    return error as Error;
  }
  throw new Error("nothing raised");
}

function gated() {
  const memory = new Memory();
  let open!: () => void;
  const opened = new Promise<void>((resolve) => (open = resolve));
  class Slow extends Wrapper {
    override async wrap(
      method: string,
      ...args: [...unknown[], block: () => Promise<unknown>]
    ): Promise<unknown> {
      const result = await super.wrap(method, ...args);
      if (["features", "get", "getMulti", "getAll"].includes(method)) await opened;
      return result;
    }
  }
  const memoizable = new Memoizable(new Slow(memory));
  memoizable.memoize = true;
  return { memoizable, open };
}

describe("Memory", () => {
  it("writes each data type to a copy of the gates", async () => {
    const memory = new Memory({ search: { actors: ["1"], groups: [] } });
    const before = await memory.get(search);
    await memory.enable(search, actorGate, thing("2"));
    await memory.enable(search, new PercentageOfTime(), thing(25));
    await memory.enable(search, new Expression(), thing({ Now: [] }));
    expect(before).toEqual({ actors: new Set(["1"]), groups: new Set() });
    expect(await memory.get(search)).toEqual({
      actors: new Set(["1", "2"]),
      groups: new Set(),
      percentage_of_time: "25",
      expression: { Now: [] },
    });
    await memory.disable(search, actorGate, thing("1"));
    await memory.disable(search, new PercentageOfTime(), thing(0));
    await memory.disable(search, new Expression(), thing(null));
    expect(await memory.get(search)).toEqual({
      actors: new Set(["2"]),
      groups: new Set(),
      percentage_of_time: "0",
    });
    await memory.enable(search, new Boolean(), thing(true));
    expect(await memory.get(search)).toEqualRuby({ ...memory.defaultConfig(), boolean: "true" });
    const gate = { key: "x", dataType: "nope" };
    await expect(memory.enable(search, gate, thing(1))).rejects.toThrow(RuntimeError);
  });

  it("keeps one class for a set gate through writes and imports", async () => {
    const memory = new Memory();
    const actors = async () => (await memory.get(search)).actors!.constructor;
    const klass = memory.defaultConfig().actors!.constructor;
    await memory.add(search);
    expect(await actors()).toBe(klass);
    await memory.enable(search, actorGate, thing("1"));
    expect(await actors()).toBe(klass);
    await memory.disable(search, actorGate, thing("1"));
    expect(await actors()).toBe(klass);
    for (const value of [["1"], new globalThis.Set(["1"])]) {
      await memory.import(new Memory({ search: { actors: value } }));
      expect(await actors()).toBe(klass);
      await memory.enable(search, actorGate, thing("2"));
      expect(await actors()).toBe(klass);
    }
  });

  it("raises NoMethodError for a set gate whose stored value is not a Set", async () => {
    for (const [actors, receiver] of [
      [undefined, "nil"],
      [null, "nil"],
      [false, "false"],
      [true, "an instance of String"],
      [5, "an instance of String"],
      ["100", "an instance of String"],
      [{ a: 1 }, "an instance of Hash"],
    ] as const) {
      const memory = new Memory({ search: actors === undefined ? {} : { actors } });
      const stored = await memory.get(search);
      const actor = thing("42");
      const error = (operator: string) =>
        new NoMethodError(`undefined method '${operator}' for ${receiver}`);
      await expect(memory.enable(search, actorGate, actor)).rejects.toThrow(error("|"));
      await expect(memory.disable(search, actorGate, actor)).rejects.toThrow(error("-"));
      expect(await memory.get(search)).toBe(stored);
    }
    const memory = new Memory({ search: { actors: ["9"] } });
    await memory.enable(search, actorGate, thing("42"));
    expect(await memory.get(search)).toEqual({ actors: new Set(["9", "42"]) });
  });

  it("shares a frozen config for unknown features and a frozen set of features", async () => {
    const memory = new Memory();
    const { groups } = await memory.get(other);
    expect(() => (groups as Set<string>).add("a")).toThrow(FrozenError);
    const features = await memory.features();
    expect(await memory.features()).toBe(features);
    expect(() => features.add("a")).toThrow(FrozenError);
    await memory.add({ key: "constructor" });
    await memory.add({ key: "__proto__" });
    expect([...(await memory.features())]).toEqual(["constructor", "__proto__"]);
    await memory.remove({ key: "__proto__" });
    expect([...(await memory.features())]).toEqual(["constructor"]);
  });

  it("imports, keeps newer flags on request, and never moves its version back", async () => {
    const [older, newer] = [1, 2].map((number) => new Flipper.SyncVersion("a", number));
    const memory = new Memory({ search: {} });
    await memory.setSyncVersion(newer);
    const source = new Memory({ other: {} });
    await source.setSyncVersion(older);
    await memory.import(source, { keepNewer: true });
    expect([...(await memory.features())]).toEqual(["search"]);
    const yielded: unknown[] = [];
    await memory.import(source, undefined, (...args) => yielded.push(args));
    expect(yielded).toEqual([[{ other: {} }, older]]);
    const snapshot = await memory.snapshot();
    await memory.add(search);
    expect([...(await snapshot.features())]).toEqual(["other"]);
    expect(await snapshot.syncVersion()).toBe(newer);
  });

  it("keeps its features and version when it is duplicated", async () => {
    const memory = new Memory({ search: { boolean: "true" } });
    const copy = rbObjDup(memory);
    expect([...(await copy.features())]).toEqual(["search"]);
    expect(await copy.syncVersion()).toBeNull();
  });

  it("inspects gate keys as Symbols", () => {
    expect(new Memory({ x: { boolean: null } }).inspect()).toMatch(
      /^#<Flipper::Adapters::Memory:\d+ name=:memory, source=\{"x"=>\{:boolean=>nil\}\}>$/,
    );
  });
});

describe("Adapter", () => {
  it("delegates its version to the adapter it wraps, and describes the stack", async () => {
    const memory = new Memory();
    const adapter = new Memoizable(new Strict(memory));
    const version = new Flipper.SyncVersion("a", 1);
    await adapter.setSyncVersion(version);
    expect(await memory.syncVersion()).toBe(version);
    expect(await adapter.syncVersion()).toBe(version);
    expect(adapter.adapterStack()).toBe("memoizable -> strict -> memory");
    expect(adapter.isReadOnly()).toBe(false);
    expect(Flipper.Adapter.ClassMethods.from(adapter)).toBe(adapter);
    expect(Flipper.Adapter.ClassMethods.from({ adapter: memory })).toBe(memory);
    expect(() => memory.ensureNotReservedKeyBang({ key: "__flipper_x" })).toThrow(
      Flipper.ReservedKeyError,
    );
    memory.ensureNotReservedKeyBang(search);
  });

  it("exports through a Memoizable's Hash and reads it back", async () => {
    const memoizable = new Memoizable(new Memory({ search: { actors: ["1"], boolean: true } }));
    memoizable.memoize = true;
    const exported = await memoizable.export();
    expect(exported.contents).toBe(
      '{"version":1,"features":{"search":{"actors":["1"],"boolean":"true"}}}',
    );
    const memory = new Memory();
    await memory.import(memoizable);
    expect(await memory.getAll()).toEqual(exported.features());
  });
});

describe("Wrapper", () => {
  it("does not forward a block to the adapter it wraps", async () => {
    const memory = new Memory();
    let calls = 0;
    const wrapper = new Wrapper(memory) as unknown as InstanceType<typeof Memory>;
    await wrapper.import(new Memory({ search: { boolean: "true" } }), {}, () => calls++);
    expect(calls).toBe(0);
    expect([...(await memory.features())]).toEqual(["search"]);
  });
});

describe("Exporter", () => {
  it("looks its version up as an Integer", () => {
    const build = (version: unknown) => () =>
      Flipper.Exporter.build({ version: version as number });
    expect(build(1)()).toBeInstanceOf(Flipper.Exporters.Json.V1);
    expect(build("1")).toThrow('key not found: "1"');
    expect(build(2)).toThrow("key not found: 2");
  });
});

describe("Json::Export", () => {
  it.each([
    ["{", "Flipper::Exporters::Json::JsonError", RubyJSON.ParserError],
    ["{}", "Flipper::Exporters::Json::InvalidError", KeyError],
  ])("keeps the cause of the error it raises for %s", (contents, message, cause) => {
    const error = rescued(() => new Flipper.Exporters.Json.Export({ contents }).features());
    expect(error.message).toBe(message);
    expect(error.cause).toBeInstanceOf(cause);
  });

  it("reads false features as none", () => {
    const contents = JSON.stringify({ features: false });
    expect(new Flipper.Exporters.Json.Export({ contents }).features()).toEqual({});
  });

  it.each([
    ['{"features":5}', "Flipper::Exporters::Json::InvalidError"],
    ['{"features":{"a":"str"}}', "Flipper::Exporters::Json::InvalidError"],
    ["[]", "Flipper::Exporters::Json::InvalidError"],
    ["", "Flipper::Exporters::Json::JsonError"],
  ])("raises for %s", (contents, message) => {
    expect(() => new Flipper.Exporters.Json.Export({ contents }).features()).toThrow(message);
  });
});

describe("Memoizable", () => {
  it("answers null for a feature the adapter's getMulti left out", async () => {
    class Partial extends Memory {
      override async getMulti() {
        return {};
      }
    }
    const memoizable = new Memoizable(new Partial());
    memoizable.memoize = true;
    expect((await memoizable.getMulti([search]))["search"]).toBeNull();
  });

  it("answers default gates for a feature the memoized getAll did not have", async () => {
    const { memoizable, open } = gated();
    open();
    await memoizable.add(search);
    for (let i = 0; i < 2; i++) {
      const all = await memoizable.getAll();
      expect([...(all as Map<string, unknown>).keys()]).toEqual(["search"]);
      expect(hashAref(all, "other")).toEqualRuby(memoizable.defaultConfig());
    }
    expect(Object.keys(await memoizable.getMulti([other, search]))).toEqual(["other", "search"]);
  });

  it("does not memoize a read that was in flight when the flag changed", async () => {
    const { memoizable, open } = gated();
    const reads = [
      memoizable.get(search),
      memoizable.getMulti([search]),
      memoizable.getAll(),
      memoizable.features(),
    ];
    await memoizable.add(search);
    await memoizable.enable(search, actorGate, thing("1"));
    open();
    await Promise.all(reads);
    expect(memoizable.cache).toEqual({});
    expect((await memoizable.get(search)).actors).toEqual(new Set(["1"]));
    expect(await memoizable.get(search)).toBe(memoizable.cache["feature/search"]);
  });

  it("does not memoize a read of a feature that was enabled while it was in flight", async () => {
    const { memoizable, open } = gated();
    const read = memoizable.get(search);
    await memoizable.enable(search, new Boolean(), thing(true));
    open();
    expect((await read).boolean ?? null).toBeNull();
    expect(memoizable.cache).toEqual({});
    expect((await memoizable.get(search)).boolean).toBe("true");
  });

  it("forwards a missing method to its adapter, and is not a thenable", async () => {
    const memory = new Memory();
    const memoizable = new Memoizable(memory);
    expect(memoizable.methodMissing("inspect")).toBe(memory.inspect());
    expect(await (memoizable as unknown as typeof memory).snapshot()).toBeInstanceOf(Memory);
    expect(await Promise.resolve(memoizable)).toBe(memoizable);
  });
});

describe("Strict", () => {
  it("raises, warns, calls or ignores as its handler says", async () => {
    const message = 'Could not find feature "search". Call `Flipper.add("search")` to create it.';
    const memory = new Memory();
    await expect(new Strict(memory, "raise").get(search)).rejects.toThrow(
      new Strict.NotFound("search"),
    );
    await expect(new Strict(memory, true).getMulti([search])).rejects.toThrow(message);
    await expect(new Strict(memory, "raise").add(search)).rejects.toThrow(message);
    expect(await captureOutput(() => new Strict(memory, "warn").get(search))).toBe(`${message}\n`);
    const called: unknown[] = [];
    await new Strict(memory, (feature) => called.push(feature)).get(search);
    expect(called).toEqual([search]);
    for (const handler of ["noop", false, null]) await new Strict(memory, handler).get(search);
  });

  it("scopes adding and sync mode to the async call chain", async () => {
    const strict = new Strict(new Memory(), "raise");
    for (const scope of [
      (block: () => Promise<unknown>) => Strict.adding("search", block),
      (block: () => Promise<unknown>) => Strict.withSyncMode(block),
    ]) {
      let finish!: () => void;
      const finished = new Promise<void>((resolve) => (finish = resolve));
      const adding = scope(async () => {
        await finished;
        return await strict.add(search);
      });
      await expect(strict.get(other)).rejects.toThrow(Strict.NotFound);
      await expect(strict.add(search)).rejects.toThrow(Strict.NotFound);
      finish();
      expect(await adding).toBe(true);
      await strict.remove(search);
    }
    await expect(Strict.adding("search", () => strict.get(search))).rejects.toThrow(
      Strict.NotFound,
    );
  });
});

describe("Failover and Failsafe", () => {
  class Rejecting extends Wrapper {
    readonly error: Error;

    constructor(adapter: Adapter, error: Error) {
      super(adapter);
      this.error = error;
    }

    override async wrap(): Promise<unknown> {
      await Promise.resolve();
      throw this.error;
    }
  }

  it.each([
    new IOError("storage is down"),
    new Error("storage is down"),
    new TypeError("storage is down"),
  ])("catches a rejected read, not only a thrown one: %o", async (error) => {
    const secondary = new Memory({ search: { boolean: "true" } });
    const failover = new Failover(new Rejecting(new Memory(), error), secondary);
    expect([...(await failover.features())]).toEqual(["search"]);
    expect((await failover.get(search)).boolean).toBe("true");
    expect(Object.keys(await failover.getMulti([search]))).toEqual(["search"]);
    expect(Object.keys(await failover.getAll())).toEqual(["search"]);
    expect(await failover.syncVersion()).toBeNull();
    await expect(failover.add(search)).rejects.toThrow("storage is down");

    const failsafe = new Failsafe(new Rejecting(new Memory(), error));
    expect([...(await failsafe.features())]).toEqual([]);
    expect(await failsafe.get(search)).toEqual({});
    expect(await failsafe.enable(search, actorGate, thing("1"))).toBe(false);
    await failsafe.setSyncVersion(new Flipper.SyncVersion("a", 1));

    const sync = await Sync.new(new Memory(), new Rejecting(new Memory(), error));
    expect([...(await sync.features())]).toEqual([]);
  });

  it("lets an error outside StandardError or its own list through", async () => {
    const missing = new Rejecting(new Memory(), new NotImplementedError("not here"));
    await expect(new Failsafe(missing).features()).rejects.toThrow(NotImplementedError);
    await expect(new Failover(missing, new Memory()).features()).rejects.toThrow(
      NotImplementedError,
    );
    await expect(Sync.new(new Memory(), missing)).rejects.toThrow(NotImplementedError);

    const native = new Rejecting(new Memory(), new TypeError("fetch failed"));
    await expect(new Failsafe(native, { errors: [IOError] }).features()).rejects.toThrow(TypeError);
  });
});

describe("Instrumented", () => {
  it("instruments every operation with the adapter's name and the result", async () => {
    const instrumenter = new Flipper.Instrumenters.Memory();
    const memory = new Memory();
    const adapter = new Instrumented(memory, { instrumenter });
    const feature = new Flipper.Feature("search", adapter);
    const version = new Flipper.SyncVersion("a", 1);
    const group = { feature_name: "search" };
    const gate = { ...group, gate_name: "actor", thing_value: "1" };

    await adapter.add(feature);
    await adapter.enable(feature, actorGate, thing("1"));
    await adapter.disable(feature, actorGate, thing("1"));
    await adapter.get(feature);
    await adapter.getMulti([feature]);
    await adapter.getAll();
    await adapter.features();
    await adapter.setSyncVersion(version);
    await adapter.syncVersion();
    await adapter.import(new Memory());
    await adapter.export();
    await adapter.clear(feature);
    await adapter.remove(feature);

    const { events } = instrumenter;
    expect(new Set(events.map((event) => event.name))).toEqual(
      new Set(["adapter_operation.flipper"]),
    );
    expect(events.map(({ payload: { adapter_name, result, ...rest } }) => rest)).toEqual([
      { operation: "add", ...group },
      { operation: "enable", ...gate },
      { operation: "disable", ...gate },
      { operation: "get", ...group },
      { operation: "get_multi", feature_names: ["search"] },
      { operation: "get_all" },
      { operation: "features" },
      { operation: "set_sync_version", version },
      { operation: "sync_version" },
      { operation: "import" },
      { operation: "export", format: "json", version: 1 },
      { operation: "clear", ...group },
      { operation: "remove", ...group },
    ]);
    expect(events.every(({ payload }) => payload.adapter_name === "memory")).toBe(true);
    expect(events[8].payload.result).toBe(version);
    expect(adapter.adapterStack()).toBe("instrumented");
  });
});

describe("OperationLogger", () => {
  it("records each operation's arguments and keywords, and inspects itself", async () => {
    const logger = new OperationLogger(new Memory());
    const feature = new Flipper.Feature("search", logger);
    await logger.add(feature);
    await logger.getAll({ cacheBust: true });
    expect(logger.count()).toBe(2);
    expect(logger.last("add")!.args).toEqual([feature]);
    expect(logger.last("getAll")!.kwargs).toEqual({ cacheBust: true });
    expect(logger.last("remove")).toBeNull();
    expect(logger.type("add").length).toBe(1);
    logger.reset();
    expect(logger.inspect()).toMatch(
      /^#<Flipper::Adapters::OperationLogger:0x[0-9a-f]+ @name=:operation_logger, @operations=\[\], @adapter=#<Flipper::Adapters::Memory/,
    );
  });
});

describe("ActorLimit", () => {
  it("scopes sync mode to the async call chain", async () => {
    const flipper = Flipper.new(new ActorLimit(new Memory(), 0));
    let finish!: () => void;
    const finished = new Promise<void>((resolve) => (finish = resolve));
    const syncing = ActorLimit.withSyncMode(async () => {
      await finished;
      return await flipper.enableActor("search", new Flipper.Actor("User;1"));
    });
    await expect(flipper.enableActor("search", new Flipper.Actor("User;2"))).rejects.toThrow(
      ActorLimit.LimitExceeded,
    );
    finish();
    expect(await syncing).toBe(true);
  });
});

describe("Sync", () => {
  it("runs the synchronizer it is given, and imports what was exported", async () => {
    let calls = 0;
    const adapter = await Flipper.Adapters.Sync.new(new Memory(), new Memory(), {
      synchronizer: () => calls++,
    });
    expect(calls).toBe(1);
    await adapter.getAll();
    expect(calls).toBe(2);
  });

  it("round-trips a feature set through Flipper.import and Flipper.export", async () => {
    await Flipper.enableActor("search", new Flipper.Actor("User;1"));
    await Flipper.enable("stats");
    const exported = await Flipper.export();
    const all = await Flipper.adapter.getAll();

    Flipper.configuration = null;
    Flipper.configure((config) => config.use(Strict, "raise"));
    expect(await Flipper.import(exported)).toBe(true);
    expect(await Flipper.adapter.getAll()).toEqualRuby(all);
  });
});
