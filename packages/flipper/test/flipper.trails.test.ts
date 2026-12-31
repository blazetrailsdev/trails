import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { kernelCatch, kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { LOAD_PATH } from "@blazetrails/ruby-compat/load";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { stdout } from "@blazetrails/ruby-compat/process-adapter";
import { Set } from "@blazetrails/ruby-compat/set";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { describe, expect, it } from "vitest";
import { Flipper } from "../lib/flipper.js";
import { captureOutput, silence } from "./support/spec-helpers.js";

describe("errors", () => {
  it("build upstream's messages", () => {
    expect(new Flipper.GateNotFound("a").message).toBe('Could not find gate for "a"');
    const reserved = new Flipper.ReservedKeyError("_flipper_x");
    expect(reserved).toBeInstanceOf(ArgumentError);
    expect(reserved).not.toBeInstanceOf(Flipper.Error);
    expect(reserved.key).toBe("_flipper_x");
    expect(reserved.message).toBe(
      `"_flipper_x" is reserved for Flipper's internal use and cannot be used as a feature name`,
    );
    expect(new Flipper.InvalidConfigurationValue().message).toBe(
      "Configuration value is not valid.",
    );
    expect(new Flipper.InvalidConfigurationValue("").message).toBe("");
    expect(new Flipper.DuplicateGroup()).toBeInstanceOf(StandardError);
  });
});

describe("errors raised from a rescue", () => {
  it("carry the rescued error as their cause", () => {
    const { Groups, Registry, Typecast } = Flipper;
    const host = { groupsRegistry: new Registry<InstanceType<typeof Flipper.Types.Group>>() };
    Groups.register.call(host, "admins");
    for (const [block, klass, message, cause] of [
      [() => Typecast.toInteger({}), ArgumentError, "to an integer", NoMethodError],
      [() => Typecast.toFloat({}), ArgumentError, "to a float", NoMethodError],
      [() => Typecast.toNumber({}), ArgumentError, "to a number", NoMethodError],
      [
        () => Groups.register.call(host, "admins"),
        Flipper.DuplicateGroup,
        "Group :admins has already been registered",
        Registry.DuplicateKey,
      ],
    ] as const) {
      let error: unknown;
      try {
        block();
      } catch (e) {
        error = e;
      }
      expect(error).toBeInstanceOf(klass);
      expect((error as Error).message).toContain(message);
      expect((error as Error).cause).toBeInstanceOf(cause);
    }
  });
});

describe("version", () => {
  it("does not deprecate the Ruby version ruby-compat reports", () => {
    expect(Flipper.isDeprecatedRubyVersion()).toBe(false);
    expect(Flipper.METADATA.changelog_uri).toBe(
      "https://github.com/flippercloud/flipper/releases/tag/v1.5.1",
    );
  });
});

describe("Memory", () => {
  it("records the event once an async block settles, over a copy of the payload", async () => {
    const instrumenter = new Flipper.Instrumenters.Memory();
    const payload = { a: 1 };
    const error = new Flipper.DuplicateGroup("taken");
    await expect(
      instrumenter.instrument("x", payload, async (yielded) => {
        yielded.b = 2;
        await Promise.resolve();
        expect(instrumenter.events).toEqual([]);
        throw error;
      }),
    ).rejects.toBe(error);
    expect(payload).toEqual({ a: 1 });
    expect(instrumenter.eventByName("x")!.payload).toEqual({
      a: 1,
      b: 2,
      exception: ["Flipper::DuplicateGroup", "taken"],
      exception_object: error,
    });
    expect(instrumenter.eventsByName("y")).toEqual([]);
    expect(instrumenter.eventByName("y")).toBeNull();
    instrumenter.reset();
    expect(instrumenter.events).toEqual([]);
  });
});

describe("Memory under a throw", () => {
  it("records the event without an exception, since no rescue sees a throw", async () => {
    const instrumenter = new Flipper.Instrumenters.Memory();
    const caught = await kernelCatch("halt", () =>
      instrumenter.instrument("x", {}, () => kernelThrow("halt", 1)),
    );
    expect(caught).toBe(1);
    expect(instrumenter.events.map((event) => event.payload)).toEqual([{}]);
  });
});

describe("spec helpers", () => {
  it("capture and silence output", async () => {
    expect(await captureOutput(() => stdout.write("hi"))).toBe("hi");
    expect(await captureOutput(() => silence(() => stdout.write("hi")))).toBe("");
  });
});

describe("Typecast", () => {
  it("reads feature names that are Object.prototype members as data", () => {
    const source = JSON.parse('{"constructor":{"boolean":true},"__proto__":{"actors":["a"]}}');
    const result = Flipper.Typecast.featuresHash(source);
    expect(Object.entries(result)).toEqual([
      ["constructor", { boolean: "true" }],
      ["__proto__", { actors: new Set(["a"]) }],
    ]);
  });

  it("round trips non-ASCII text and bytes that are not UTF-8 through gzip", () => {
    const { Typecast } = Flipper;
    for (const source of ["café 日本", Uint8Array.of(97, 255)])
      expect(Typecast.fromGzip(Typecast.toGzip(source))).toEqual(source);
  });

  it("converts a Hash to a set of pairs and bytes to an Integer, and raises without empty?", () => {
    const { Typecast } = Flipper;
    expect(Typecast.toSet({ a: 1 })).toEqual(new Set([["a", 1]]));
    expect(Typecast.toSet(new Map([["a", 1]]))).toEqual(new Set([["a", 1]]));
    const one = Uint8Array.of(0x31);
    expect([Typecast.toNumber(one), Typecast.toBoolean(one)]).toEqual([1, true]);
    const subject = (value: unknown) => () => Typecast.toSet(value as never);
    expect(subject(1)).toThrow("undefined method 'empty?' for an instance of Integer");
    expect(subject(true)).toThrow("undefined method 'empty?' for true");
    expect(subject(Typecast.toFloat(1))).toThrow("'empty?' for an instance of Float");
  });
});

describe("Registry", () => {
  it("does not find Object.prototype members, and names a registered key when it raises", () => {
    const registry = new Flipper.Registry();
    expect(registry.get("constructor")).toBeNull();
    expect(registry.isKey("constructor")).toBe(false);
    expect(registry.add("constructor", 1)).toBe(1);
    expect(() => registry.add("constructor", 2)).toThrow("constructor is already registered");
  });
});

describe("SyncVersion", () => {
  it("keeps a colon in the scope, and hashes and inspects by scope and number", () => {
    const version = Flipper.SyncVersion.parse("https://a.test:42")!;
    expect([version.scope, version.number]).toEqual(["https://a.test", 42]);
    expect(version.hash()).toBe(new Flipper.SyncVersion("https://a.test", 42).hash());
    expect(version.eql(new Flipper.SyncVersion("https://b.test", 42))).toBe(false);
    expect(Flipper.SyncVersion.parse(Uint8Array.of(0x61, 0x3a, 0x31))).toEqualRuby(
      new Flipper.SyncVersion("a", 1n),
    );
    expect(version.inspect()).toBe("#<Flipper::SyncVersion https://a.test:42>");
  });
});

describe("Configuration#statsd=", () => {
  it("requires flipper's own subscriber file, whatever the load path holds", async () => {
    const dir = Dir.mktmpdir("flipper");
    LOAD_PATH.unshift(dir);
    try {
      FileUtils.mkdirP(File.join(dir, "instrumentation"));
      File.write(File.join(dir, "instrumentation/statsd.js"), 'throw new Error("wrong file");');
      await Flipper.configuration.setStatsd(null);
      expect(Flipper.configuration.statsd).toBeNull();
    } finally {
      LOAD_PATH.splice(LOAD_PATH.indexOf(dir), 1);
      FileUtils.rmRf(dir);
    }
  });
});
