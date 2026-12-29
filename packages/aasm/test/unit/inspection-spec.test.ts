/* eslint-disable @typescript-eslint/no-explicit-any */
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { beforeEach, describe, expect, it } from "vitest";
import { ComplexExample } from "../models/complex-example.js";
import { Conversation } from "../models/conversation.js";
import { Foo, FooTwo } from "../models/foo.js";
import { MultiTransitioner } from "../models/multi-transitioner.js";
import { ValidStateName } from "../models/valid-state-name.js";
import { names } from "../support/names.js";
import { withoutI18n } from "../support/without-i18n.js";
import "../test-helper.js";

describe("inspection for common cases", () => {
  it("should support the new DSL", async () => {
    expect(rbObjRespondTo(Foo.aasm(), "states")).toBe(true);
    expect(names(Foo.aasm().states)).toContain("open");
    expect(names(Foo.aasm().states)).toContain("closed");

    expect(rbObjRespondTo(Foo.aasm(), "initialState")).toBe(true);
    expect(Foo.aasm().initialState()).toBe("open");

    expect(rbObjRespondTo(Foo.aasm(), "events")).toBe(true);
    expect(names(Foo.aasm().events)).toContain("close");
    expect(names(Foo.aasm().events)).toContain("null");
  });

  describe("instance level inspection", () => {
    let foo: any;
    beforeEach(() => {
      foo = new Foo();
    });
    let two: any;
    beforeEach(() => {
      two = new FooTwo();
    });
    let multi: any;
    beforeEach(() => {
      multi = new MultiTransitioner();
    });

    it("delivers all states", async () => {
      const states: any = foo.aasm().states();
      expect(names(states)).toContain("open");
      expect(names(states)).toContain("closed");
      expect(names(states)).toContain("final");

      const permittedStates: any = await foo.aasm().states({ permitted: true });
      expect(names(permittedStates)).toContain("closed");
      expect(names(permittedStates)).not.toContain("open");
      expect(names(permittedStates)).not.toContain("final");

      const blockedStates: any = await foo.aasm().states({ permitted: false });
      expect(names(blockedStates)).toContain("closed");
      expect(names(blockedStates)).not.toContain("open");
      expect(names(blockedStates)).toContain("final");

      await foo.close();
      expect(await foo.aasm().states({ permitted: true })).toHaveLength(0);
    });

    it("delivers all states for subclasses", async () => {
      let states: any = two.aasm().states();
      expect(names(states)).toContain("open");
      expect(names(states)).toContain("closed");
      expect(names(states)).toContain("final");
      expect(names(states)).toContain("foo");

      states = await two.aasm().states({ permitted: true });
      expect(names(states)).toContain("closed");
      expect(names(states)).not.toContain("open");
      expect(names(states)).not.toContain("final");

      await two.close();
      expect(await two.aasm().states({ permitted: true })).toHaveLength(0);
    });

    it("delivers all events", async () => {
      const events: any = foo.aasm().events();
      expect(names(events)).toContain("close");
      expect(names(events)).toContain("null");
      await foo.close();
      expect(foo.aasm().events()).toHaveLength(0);
    });

    it("delivers permitted states when multiple transitions are defined", async () => {
      multi.canRun = false;
      let states: any = await multi.aasm().states({ permitted: true });
      expect(names(states)).not.toContain("running");
      expect(names(states)).toContain("dancing");

      multi.canRun = true;
      states = await multi.aasm().states({ permitted: true });
      expect(names(states)).toContain("running");
      expect(names(states)).not.toContain("dancing");
    });

    it("transitions to correct state if from state is missing from one transitions", async () => {
      await multi.sleep();
      expect(multi.aasm().currentState).toBe("sleeping");
    });
  });

  it("should list states in the order they have been defined", async () => {
    expect(names(Conversation.aasm().states)).toEqual([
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
    expect(names(ValidStateName.aasm().states)).toContain("invalid");
    expect(names(ValidStateName.aasm().states)).toContain("valid");

    const argument: any = new ValidStateName();
    expect(argument.isInvalid()).toBeTruthy();
    expect(argument.aasm().currentState).toBe("invalid");

    await argument.validBang();
    expect(argument.isValid()).toBeTruthy();
    expect(argument.aasm().currentState).toBe("valid");
  });
});

describe("aasm.states_for_select", () => {
  describe("without I18n", () => {
    withoutI18n();

    it("should return a select friendly array of states", async () => {
      expect(rbObjRespondTo(Foo.aasm(), "statesForSelect")).toBe(true);
      expect(Foo.aasm().statesForSelect).toEqual([
        ["Open", "open"],
        ["Closed", "closed"],
        ["Final", "final"],
      ]);
    });
  });
});

describe("aasm.from_states_for_state", () => {
  it("should return all from states for a state", async () => {
    expect(rbObjRespondTo(ComplexExample.aasm(), "fromStatesForState")).toBe(true);
    const froms: any = ComplexExample.aasm().fromStatesForState("active");
    for (const from of ["pending", "passive", "suspended"]) expect(froms).toContain(from);
  });

  it("should return from states for a state for a particular transition only", async () => {
    const froms: any = ComplexExample.aasm().fromStatesForState("active", {
      transition: "unsuspend",
    });
    for (const from of ["suspended"]) expect(froms).toContain(from);
  });
});

describe("permitted events", () => {
  let foo: any;
  beforeEach(() => {
    foo = new Foo();
  });

  it("work", async () => {
    expect(names(await foo.aasm().events({ permitted: true }))).toContain("close");
    expect(names(await foo.aasm().events({ permitted: true }))).not.toContain("null");
  });

  it("should not include events in the reject option", async () => {
    expect(names(await foo.aasm().events({ permitted: true, reject: "close" }))).not.toContain(
      "close",
    );
    expect(names(await foo.aasm().events({ permitted: true, reject: ["close"] }))).not.toContain(
      "close",
    );
  });
});

describe("not permitted events", () => {
  let foo: any;
  beforeEach(() => {
    foo = new Foo();
  });

  it("work", async () => {
    expect(names(await foo.aasm().events({ permitted: false }))).toContain("null");
    expect(names(await foo.aasm().events({ permitted: false }))).not.toContain("close");
  });

  it("should not include events in the reject option", async () => {
    expect(await foo.aasm().events({ permitted: false, reject: "null" })).toEqual([]);
  });
});
