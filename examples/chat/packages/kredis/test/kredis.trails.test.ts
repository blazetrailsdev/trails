import { describe, expect, it } from "vitest";
import { include, Notifications, type Extended } from "@blazetrails/activesupport";
import { BaseError, Redis } from "@blazetrails/redis";
import { includedModules } from "@blazetrails/ruby-compat/include";
import { methodMissingPrototype } from "@blazetrails/ruby-compat/method-missing-proxy";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import { Attributes, Kredis, Types } from "../lib/kredis.js";
import type { Scalar } from "../lib/types/scalar.js";
import "./test-helper.js";

class RecordingRedis extends Redis {
  sent: unknown[] = [];

  override sendCommand<T>(command: unknown[]): Promise<T> {
    this.sent.push(command);
    return Promise.resolve(null as T);
  }

  override sendBlockingCommand<T>(command: unknown[]): Promise<T> {
    return this.sendCommand(command);
  }
}

class ForwardingRedis {
  redis = new RecordingRedis();

  methodMissing(method: string, ...args: unknown[]): unknown {
    return rbFSend(this.redis, method, ...args);
  }
}

methodMissingPrototype(ForwardingRedis, { delegate: () => null });

const HASH_IN_OPTIONAL_POSITIONAL = [
  "bitcount",
  "bitpos",
  "geodist",
  "hrandfield",
  "jsonArrlen",
  "jsonClear",
  "jsonDebugMemory",
  "jsonDel",
  "jsonForget",
  "jsonObjkeys",
  "jsonObjlen",
  "jsonStrlen",
  "jsonType",
  "srandmember",
  "xgroup",
  "xinfo",
];

function commandNames(): string[] {
  return includedModules(Redis)
    .flatMap((mod) => Object.keys(mod as object))
    .filter(
      (name) =>
        /^[a-z]/.test(name) &&
        !Object.hasOwn(Types.Proxy.prototype, name) &&
        name !== "methodMissing",
    );
}

describe("Kredis over Redis", () => {
  it("keeps each concurrent multi on its own pipeline", async () => {
    const left = await Kredis.uniqueList("left");
    const right = await Kredis.uniqueList("right");

    await Promise.all([
      ...Array.from({ length: 5 }, (_, i) => left.append([`l${i}`])),
      ...Array.from({ length: 5 }, (_, i) => right.append([`r${i}`])),
    ]);

    expect((await left.elements()).sort()).toEqual(["l0", "l1", "l2", "l3", "l4"]);
    expect((await right.elements()).sort()).toEqual(["r0", "r1", "r2", "r3", "r4"]);
  });

  it("does not leave the pipeline set when the multi block raises", async () => {
    const proxy = await Kredis.proxy("something");

    await expect(
      proxy.multi(() => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");

    await proxy.set("one");
    expect(await proxy.get()).toEqual("one");
  });

  it("passes the arguments of multi on to the connection", async () => {
    const received: unknown[] = [];
    const connection = {
      async multi(...args: unknown[]) {
        const block = args.pop() as (pipeline: unknown) => unknown;
        received.push(...args);
        await block(connection);
        return [];
      },
    };
    const proxy = new Types.Proxy(connection as unknown as Redis, "something");

    await proxy.multi({ watch: ["other"] }, () => {
      expect(proxy.pipeline).toBe(connection);
    });

    expect(received).toEqual([{ watch: ["other"] }]);
    expect(proxy.pipeline).toBeNull();
  });

  it("answers plain readers through the after_change proxy", async () => {
    const names = await Kredis.list("names", { typed: "integer", afterChange: () => {} });

    expect(names.typed).toEqual("integer");
    expect(names.key).toEqual("kredis-test:names");
  });

  it("runs after_change only for a changing operation", async () => {
    let calls = 0;
    const names = await Kredis.list("names", { afterChange: () => (calls += 1) });

    await names.elements();
    expect(calls).toEqual(0);
    await names.append("david");
    expect(calls).toEqual(1);
  });

  it("instruments each command with its key and arguments", async () => {
    const messages: unknown[] = [];
    const subscriber = Notifications.subscribe("proxy.kredis", (event: { payload: unknown }) => {
      messages.push((event.payload as { message: string }).message);
    });
    try {
      await (await Kredis.proxy("mykey")).set("one");
    } finally {
      Notifications.unsubscribe(subscriber);
    }

    expect(messages).toEqual(['SET kredis-test:mykey ["one"] ']);
  });

  it("logs a predicate and a hash argument as Ruby does", async () => {
    const messages: unknown[] = [];
    const subscriber = Notifications.subscribe("proxy.kredis", (event: { payload: unknown }) => {
      messages.push((event.payload as { message: string }).message);
    });
    try {
      const proxy = await Kredis.proxy("mykey");
      await proxy.isExists();
      await proxy.hset({ a: "1" });
      await proxy.del();
      await proxy.set("one", { nx: true });
    } finally {
      Notifications.unsubscribe(subscriber);
    }

    expect(messages).toEqual([
      "EXISTS? kredis-test:mykey  ",
      'HSET kredis-test:mykey [{"a"=>"1"}] ',
      "DEL kredis-test:mykey  ",
      'SET kredis-test:mykey ["one"] {:nx=>true}',
    ]);
  });

  it("logs a hash as an argument or as keywords where the redis command does", async () => {
    const messages: unknown[] = [];
    const subscriber = Notifications.subscribe("proxy.kredis", (event: { payload: unknown }) => {
      messages.push((event.payload as { message: string }).message);
    });
    try {
      const proxy = new Types.Proxy(new RecordingRedis(), "mykey");
      await proxy.xadd({ a: "1" });
      await proxy.xadd({ a: "1" }, { maxlen: 5 });
      await proxy.jsonSet("$", { a: 1 });
      await proxy.jsonSet("$", { a: 1 }, { nx: true });
      await proxy.jsonMerge("$", { a: 1 });
      await proxy.vsetattr("el", { a: 1, b: "" });
      await proxy.jsonArrappend("$", { a: 1 });
      await proxy.jsonArrappend("$", { a: 1 }, { raw: true });
      await proxy.jsonArrappend("$", { raw: "text" });
      await proxy.jsonArrindex("$", { a: 1 }, { start: 1 });
      await proxy.jsonArrinsert("$", 0, { a: 1 });
      await proxy.jsonArrinsert("$", 0, "1", { raw: true });
      await proxy.jsonMset("$", { a: 1 });
      await proxy.jsonMset("$", { a: 1 }, { raw: true });
      await proxy.hset({ a: "1" });
      await proxy.hsetex({ a: "1" });
      await proxy.hsetex({ a: "1" }, { ex: 5 });
      await proxy.mappedHmset({ a: "1" });
    } finally {
      Notifications.unsubscribe(subscriber);
    }

    expect(messages).toEqual([
      'XADD mykey [{"a"=>"1"}] ',
      'XADD mykey [{"a"=>"1"}] {:maxlen=>5}',
      'JSON_SET mykey ["$", {"a"=>1}] ',
      'JSON_SET mykey ["$", {"a"=>1}] {:nx=>true}',
      'JSON_MERGE mykey ["$", {"a"=>1}] ',
      'VSETATTR mykey ["el", {"a"=>1, "b"=>""}] ',
      'JSON_ARRAPPEND mykey ["$", {"a"=>1}] ',
      'JSON_ARRAPPEND mykey ["$", {"a"=>1}] {:raw=>true}',
      'JSON_ARRAPPEND mykey ["$", {"raw"=>"text"}] ',
      'JSON_ARRINDEX mykey ["$", {"a"=>1}] {:start=>1}',
      'JSON_ARRINSERT mykey ["$", 0, {"a"=>1}] ',
      'JSON_ARRINSERT mykey ["$", 0, "1"] {:raw=>true}',
      'JSON_MSET mykey ["$", {"a"=>1}] ',
      'JSON_MSET mykey ["$", {"a"=>1}] {:raw=>true}',
      'HSET mykey [{"a"=>"1"}] ',
      'HSETEX mykey [{"a"=>"1"}] ',
      'HSETEX mykey [{"a"=>"1"}] {:ex=>5}',
      'MAPPED_HMSET mykey [{"a"=>"1"}] ',
    ]);
  });

  it("logs a hash passed to a command redis does not define as an argument", async () => {
    const messages: unknown[] = [];
    const subscriber = Notifications.subscribe("proxy.kredis", (event: { payload: unknown }) => {
      messages.push((event.payload as { message: string }).message);
    });
    const redis = new RecordingRedis();
    try {
      const proxy = new Types.Proxy(redis, "mykey") as InstanceType<typeof Types.Proxy> & {
        fooBar(...args: unknown[]): Promise<unknown>;
      };
      await proxy.fooBar({ a: 1 });
      await proxy.set("one", { nx: true });

      const multi = await Kredis.proxy("mykey");
      await multi.multi(() => {
        messages.push(multi.logMessage("fooBar", { a: 1 }).message);
        messages.push(multi.logMessage("set", "one", { nx: true }).message);
      });
    } finally {
      Notifications.unsubscribe(subscriber);
    }

    expect(redis.sent[0]).toEqual(["foo_bar", "mykey", { a: 1 }]);
    expect(messages).toEqual([
      'FOO_BAR mykey [{"a"=>1}] ',
      'SET mykey ["one"] {:nx=>true}',
      'FOO_BAR kredis-test:mykey [{"a"=>1}] ',
      'SET kredis-test:mykey ["one"] {:nx=>true}',
    ]);
  });

  it("logs the same through a connection that forwards every command", async () => {
    const plain = new Types.Proxy(new RecordingRedis(), "mykey");
    const forwarding = new Types.Proxy(new ForwardingRedis() as unknown as Redis, "mykey");

    expect(forwarding.logMessage("set", "one", { nx: true }).message).toBe(
      'SET mykey ["one"] {:nx=>true}',
    );
    expect(forwarding.logMessage("vsetattr", "el", { a: 1 }).message).toBe(
      'VSETATTR mykey ["el", {"a"=>1}] ',
    );
    for (const name of [...commandNames(), "fooBar", "id", "connection"]) {
      for (let size = 0; size <= 8; size++) {
        const values = [...Array(size).fill("1"), { zz: "9" }];
        expect(forwarding.logMessage(name, ...values)).toEqual(plain.logMessage(name, ...values));
      }
    }
  });

  it("splits a trailing hash as every redis command does", async () => {
    const redis = new RecordingRedis();
    const proxy = new Types.Proxy(redis, "mykey");
    const wrong = new Set<string>();
    let args = 0;
    let keywords = 0;

    for (const name of commandNames()) {
      for (let size = 0; size <= 8; size++) {
        const values = [...Array(size).fill("1"), { zz: "9" }];
        redis.sent = [];
        let hash: "argument" | "keywords" | null = null;
        try {
          await (redis as unknown as Record<string, (...args: unknown[]) => unknown>)[name](
            "mykey",
            ...values,
          );
        } catch (error) {
          if (/unknown keyword/.test((error as Error).message)) hash = "keywords";
        }
        if (hash === null && /zz/.test(JSON.stringify(redis.sent))) hash = "argument";
        if (hash === null) continue;

        if (hash === "argument") args++;
        else keywords++;
        const { message } = proxy.logMessage(name, ...values);
        const logged = message.endsWith(' {:zz=>"9"}') ? "keywords" : "argument";
        if (logged !== hash) wrong.add(name);
      }
    }

    expect([...wrong].sort()).toEqual(HASH_IN_OPTIONAL_POSITIONAL);
    expect(args).toBeGreaterThan(100);
    expect(keywords).toBeGreaterThan(50);
  });

  it("shares one connection between concurrent first uses", async () => {
    const connections = Kredis.connections;
    Kredis.connections = {};
    try {
      const [first, second] = await Promise.all([
        Kredis.configuredFor("shared"),
        Kredis.configuredFor("shared"),
      ]);

      expect(second).toBe(first);
      expect(Kredis.connections.shared).toBe(first);
      await first.close();
    } finally {
      Kredis.connections = connections;
    }
  });

  it("does not wrap a type whose after_change is false", async () => {
    expect(await Kredis.list("names", { afterChange: false })).toBeInstanceOf(Types.List);
  });

  it("redefines the predicates of a repeated enum value", async () => {
    const letters = await Kredis.enum("letter", { values: ["A", "a", "a"], default: "a" });

    expect(await letters.isA()).toBe(true);
  });

  it("keeps overlapping failsafe suppressions on one type apart", async () => {
    const proxy = new Types.Proxy({} as Redis, "something");
    const finish: (() => void)[] = [];
    const down = () => Promise.reject(new BaseError("down"));

    const suppressed = [0, 1].map((i) =>
      proxy.suppressFailsafeWith({ returning: "returned" }, async () => {
        await new Promise<void>((resolve) => (finish[i] = resolve));
        return proxy.failsafe(down);
      }),
    );
    expect(await proxy.failsafe(down)).toBeNull();
    finish[0]();
    expect(await suppressed[0]).toEqual("returned");
    finish[1]();
    expect(await suppressed[1]).toEqual("returned");
    expect(await proxy.failsafe(down)).toBeNull();
  });

  it("gives each record its own default on concurrent first access", async () => {
    class Person {
      static {
        include(this, Attributes);
        Object.defineProperty(this, "name", { value: "Person" });
        (this as unknown as Extended<typeof Attributes.ClassMethods>).kredisString("nickname", {
          key: async (person: Person) => `person:${person.id}`,
          default: ":fallback",
        });
      }
      declare nickname: () => Promise<Scalar>;
      constructor(readonly id: number) {}
      fallback() {
        return `nickname ${this.id}`;
      }
    }

    const nicknames = await Promise.all([1, 2].map((id) => new Person(id).nickname()));

    expect(await Promise.all(nicknames.map((nickname) => nickname.value()))).toEqual([
      "nickname 1",
      "nickname 2",
    ]);
  });

  it("builds one type for concurrent reads of an attribute, and retries a failed one", async () => {
    let failures = 1;
    class Person {
      static {
        include(this, Attributes);
        Object.defineProperty(this, "name", { value: "Person" });
        (this as unknown as Extended<typeof Attributes.ClassMethods>).kredisString("address", {
          key: async () => {
            if (failures-- > 0) throw new Error("no key");
            return "address";
          },
        });
      }
      declare address: () => Promise<Scalar>;
    }
    const person = new Person();

    await expect(person.address()).rejects.toThrow("no key");
    const [first, second] = await Promise.all([person.address(), person.address()]);
    expect(second).toBe(first);
    expect(await person.address()).toBe(first);
  });

  it("memoizes an attribute per record", async () => {
    class Person {
      static {
        include(this, Attributes);
        Object.defineProperty(this, "name", { value: "Person" });
        (this as unknown as Extended<typeof Attributes.ClassMethods>).kredisString("address");
      }
      declare address: () => Promise<Scalar>;
      id = 1;
    }
    const person = new Person();

    expect(await person.address()).toBe(await person.address());
    expect(await new Person().address()).not.toBe(await person.address());
  });
});
