import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { kernelCatch, kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { stdout } from "@blazetrails/ruby-compat/process-adapter";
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
