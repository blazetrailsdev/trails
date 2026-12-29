/* eslint-disable @typescript-eslint/no-explicit-any */
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { beforeEach, describe, expect, it } from "vitest";
import { ComplexExampleMultiple } from "../models/complex-example.js";
import { ConversationMultiple } from "../models/conversation.js";
import { FooMultiple, FooTwoMultiple } from "../models/foo.js";
import { ValidStateNameMultiple } from "../models/valid-state-name.js";
import { names } from "../support/names.js";
import { withoutI18n } from "../support/without-i18n.js";
import "../test-helper.js";

describe("inspection for common cases", () => {
  it("should support the new DSL", async () => {
    expect(rbObjRespondTo(FooMultiple.aasm("left"), "states")).toBe(true);
    expect(FooMultiple.aasm("left").states.length).toBe(3);
    expect(names(FooMultiple.aasm("left").states)).toContain("open");
    expect(names(FooMultiple.aasm("left").states)).toContain("closed");
    expect(names(FooMultiple.aasm("left").states)).toContain("final");

    expect(rbObjRespondTo(FooMultiple.aasm("left"), "initialState")).toBe(true);
    expect(FooMultiple.aasm("left").initialState()).toBe("open");

    expect(rbObjRespondTo(FooMultiple.aasm("left"), "events")).toBe(true);
    expect(FooMultiple.aasm("left").events.length).toBe(2);
    expect(names(FooMultiple.aasm("left").events)).toContain("close");
    expect(names(FooMultiple.aasm("left").events)).toContain("null");

    expect(rbObjRespondTo(FooMultiple.aasm("right"), "states")).toBe(true);
    expect(FooMultiple.aasm("right").states.length).toBe(3);
    expect(names(FooMultiple.aasm("right").states)).toContain("green");
    expect(names(FooMultiple.aasm("right").states)).toContain("yellow");
    expect(names(FooMultiple.aasm("right").states)).toContain("red");

    expect(rbObjRespondTo(FooMultiple.aasm("right"), "initialState")).toBe(true);
    expect(FooMultiple.aasm("right").initialState()).toBe("green");

    expect(rbObjRespondTo(FooMultiple.aasm("right"), "events")).toBe(true);
    expect(FooMultiple.aasm("right").events.length).toBe(3);
    expect(names(FooMultiple.aasm("right").events)).toContain("green");
    expect(names(FooMultiple.aasm("right").events)).toContain("yellow");
    expect(names(FooMultiple.aasm("right").events)).toContain("red");
  });

  describe("instance level inspection", () => {
    let foo: any;
    beforeEach(() => {
      foo = new FooMultiple();
    });
    let two: any;
    beforeEach(() => {
      two = new FooTwoMultiple();
    });

    it("delivers all states", async () => {
      let states: any = foo.aasm("left").states();
      expect(states.length).toBe(3);
      expect(names(states)).toContain("open");
      expect(names(states)).toContain("closed");
      expect(names(states)).toContain("final");

      states = await foo.aasm("left").states({ permitted: true });
      expect(states.length).toBe(1);
      expect(names(states)).toContain("closed");
      expect(names(states)).not.toContain("open");
      expect(names(states)).not.toContain("final");

      await foo.close();
      expect(await foo.aasm("left").states({ permitted: true })).toHaveLength(0);

      states = foo.aasm("right").states();
      expect(states.length).toBe(3);
      expect(names(states)).toContain("green");
      expect(names(states)).toContain("yellow");
      expect(names(states)).toContain("red");

      states = await foo.aasm("right").states({ permitted: true });
      expect(states.length).toBe(1);
      expect(names(states)).toContain("yellow");
      expect(names(states)).not.toContain("green");
      expect(names(states)).not.toContain("red");

      await foo.yellow();
      states = await foo.aasm("right").states({ permitted: true });
      expect(states.length).toBe(2);
      expect(names(states)).toContain("red");
      expect(names(states)).toContain("green");
      expect(names(states)).not.toContain("yellow");
    });

    it("delivers all states for subclasses", async () => {
      let states: any = two.aasm("left").states();
      expect(states.length).toBe(4);
      expect(names(states)).toContain("open");
      expect(names(states)).toContain("closed");
      expect(names(states)).toContain("final");
      expect(names(states)).toContain("foo");

      states = await two.aasm("left").states({ permitted: true });
      expect(states.length).toBe(1);
      expect(names(states)).toContain("closed");
      expect(names(states)).not.toContain("open");

      await two.close();
      expect(await two.aasm("left").states({ permitted: true })).toHaveLength(0);

      states = two.aasm("right").states();
      expect(states.length).toBe(4);
      expect(names(states)).toContain("green");
      expect(names(states)).toContain("yellow");
      expect(names(states)).toContain("red");
      expect(names(states)).toContain("bar");

      states = await two.aasm("right").states({ permitted: true });
      expect(states.length).toBe(1);
      expect(names(states)).toContain("yellow");
      expect(names(states)).not.toContain("red");
      expect(names(states)).not.toContain("green");
      expect(names(states)).not.toContain("bar");

      await two.yellow();
      states = await two.aasm("right").states({ permitted: true });
      expect(states.length).toBe(2);
      expect(names(states)).toContain("green");
      expect(names(states)).toContain("red");
      expect(names(states)).not.toContain("yellow");
      expect(names(states)).not.toContain("bar");
    });

    it("delivers all events", async () => {
      let events: any = foo.aasm("left").events();
      expect(events.length).toBe(2);
      expect(names(events)).toContain("close");
      expect(names(events)).toContain("null");

      await foo.close();
      expect(foo.aasm("left").events()).toHaveLength(0);

      events = foo.aasm("right").events();
      expect(events.length).toBe(1);
      expect(names(events)).toContain("yellow");
      expect(names(events)).not.toContain("green");
      expect(names(events)).not.toContain("red");

      await foo.yellow();
      events = foo.aasm("right").events();
      expect(events.length).toBe(2);
      expect(names(events)).toContain("green");
      expect(names(events)).toContain("red");
      expect(names(events)).not.toContain("yellow");
    });
  });

  it("should list states in the order they have been defined", async () => {
    expect(names(ConversationMultiple.aasm("left").states)).toEqual([
      "needs_attention",
      "read",
      "closed",
      "awaiting_response",
      "junk",
    ]);
  });
});

describe("special cases", () => {
  it("should support valid as state name", async () => {
    expect(names(ValidStateNameMultiple.aasm("left").states)).toContain("invalid");
    expect(names(ValidStateNameMultiple.aasm("left").states)).toContain("valid");

    const argument: any = new ValidStateNameMultiple();
    expect(argument.isInvalid()).toBeTruthy();
    expect(argument.aasm("left").currentState).toBe("invalid");

    await argument.validBang();
    expect(argument.isValid()).toBeTruthy();
    expect(argument.aasm("left").currentState).toBe("valid");
  });
});

describe("aasm.states_for_select", () => {
  describe("without I18n", () => {
    withoutI18n();

    it("should return a select friendly array of states", async () => {
      expect(rbObjRespondTo(FooMultiple.aasm("left"), "statesForSelect")).toBe(true);
      expect(FooMultiple.aasm("left").statesForSelect).toEqual([
        ["Open", "open"],
        ["Closed", "closed"],
        ["Final", "final"],
      ]);
    });
  });
});

describe("aasm.from_states_for_state", () => {
  it("should return all from states for a state", async () => {
    expect(rbObjRespondTo(ComplexExampleMultiple.aasm("left"), "fromStatesForState")).toBe(true);
    const froms: any = ComplexExampleMultiple.aasm("left").fromStatesForState("active");
    for (const from of ["pending", "passive", "suspended"]) expect(froms).toContain(from);
  });

  it("should return from states for a state for a particular transition only", async () => {
    const froms: any = ComplexExampleMultiple.aasm("left").fromStatesForState("active", {
      transition: "left_unsuspend",
    });
    for (const from of ["suspended"]) expect(froms).toContain(from);
  });
});

describe("permitted events", () => {
  let foo: any;
  beforeEach(() => {
    foo = new FooMultiple();
  });

  it("work", async () => {
    expect(names(await foo.aasm("left").events({ permitted: true }))).toContain("close");
    expect(names(await foo.aasm("left").events({ permitted: true }))).not.toContain("null");

    expect(names(await foo.aasm("right").events({ permitted: true }))).toContain("yellow");
    expect(names(await foo.aasm("right").events({ permitted: true }))).not.toContain("green");
    expect(names(await foo.aasm("right").events({ permitted: true }))).not.toContain("red");
  });
});
