import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { IndexError } from "@blazetrails/ruby-compat/index-error";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbInspect } from "@blazetrails/ruby-compat/object";

describe("StateCollectionValueLookupTest", () => {
  let klass: any;
  let machine: any;
  let states: any;
  let object: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      state: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    machine = new Machine(klass, { initial: "on" }, (machine: any) => {
      machine.state("on", { value: true });
      machine.state("off", { value: false });
      machine.state("one", { value: 1 });
      machine.state("parked");
    });
    states = machine.states;
    object = new klass();
  });

  it("should find values by themselves", () => {
    expect(states.get(true, "value")).toBe(states.get("on"));
    expect(states.get(false, "value")).toBe(states.get("off"));
    expect(states.get(1, "value")).toBe(states.get("one"));
  });

  it("should not find a boolean value by its string", () => {
    expect(states.get("true", "value")).toBeNull();
    expect(states.get("false", "value")).toBeNull();
  });

  it("should not find an integer value by its string", () => {
    expect(states.get("1", "value")).toBeNull();
    expect(states.get("1", "value")).toBeNull();
  });

  // PERMANENT-SKIP: a Ruby Symbol and a Ruby String are both a JS string
  it.skip("should not find a string value by its symbol", () => {});

  it("should raise fetching a value by its string", () => {
    expect(() => {
      states.fetch("true", "value");
    }).toThrow(IndexError);
  });

  it("should still find names by their string", () => {
    expect(states.get("parked")).toBe(states.get("parked"));
    expect(states.get("parked", "qualifiedName")).toBe(states.get("parked"));
  });

  it("should not match a string attribute to a boolean state", () => {
    object.state = "true";
    expect(states.match(object)).toBeNull();
    expect(() => {
      states.matchBang(object);
    }).toThrow(ArgumentError);
  });

  it("should not match a string attribute to an integer state", () => {
    object.state = "1";
    expect(states.match(object)).toBeNull();
  });

  it("should match an equal value of another class", () => {
    object.state = 1.0;
    expect(states.match(object)).toBe(states.get("one"));
  });

  it("should agree with matches for every value", () => {
    for (const value of [true, false, 1, 1.0, "true", "false", "1", "parked", "parked", null]) {
      object.state = value;
      expect([states.match(object)], rbInspect(value)).toEqualRuby([
        states.find((state: any) => state.matches(value)) ?? null,
      ]);
    }
  });
});

describe("StateCollectionValueLookupWithMatcherTest", () => {
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      state: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    machine = new Machine(klass, { initial: "parked" }, (machine: any) =>
      machine.state("parked", { if: (value: any) => value === "P" }),
    );
    object = new klass();
  });

  it("should not match an indexed value the matcher rejects", () => {
    object.state = "parked";
    expect(machine.states.match(object)).toBeNull();
  });

  it("should match a value the matcher accepts", () => {
    object.state = "P";
    expect(machine.states.match(object)).toBe(machine.states.get("parked"));
  });
});

describe("StateCollectionValueLookupWithStatefulMatcherTest", () => {
  it("should ask an indexed matcher once", () => {
    let calls: any = 0;
    const klass: any = class {
      [key: string]: any;
      state: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    const machine: any = new Machine(klass, { initial: "parked" }, (machine: any) =>
      machine.state("idle", {
        if: (_value: any) => {
          calls += 1;
          return calls === 2;
        },
      }),
    );
    const object: any = new klass();
    object.state = "idle";
    expect(machine.states.match(object)).toBeNull();
    expect(calls).toEqual(1);
  });
});
