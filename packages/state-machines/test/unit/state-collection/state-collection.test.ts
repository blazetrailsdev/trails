import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { StateCollection } from "@blazetrails/state-machines/state-collection";
import { State } from "@blazetrails/state-machines/state";
import { IndexError } from "@blazetrails/ruby-compat/index-error";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises } from "../../support/assertions.js";

describe("StateCollectionTest", () => {
  let klass: any;
  let machine: any;
  let states: any;
  let nil: any;
  let parked: any;
  let idling: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    states = new StateCollection(machine);
    states.append((nil = new State(machine, null)));
    states.append((parked = new State(machine, "parked")));
    states.append((idling = new State(machine, "idling")));
    machine.states.concat(states);
    object = new klass();
  });

  it("should index by name", () => {
    expect(states.get("parked", "name")).toEqualRuby(parked);
  });

  it("should index by name by default", () => {
    expect(states.get("parked")).toEqualRuby(parked);
  });

  it("should index by string name", () => {
    expect(states.get("parked")).toEqualRuby(parked);
  });

  it("should index by qualified name", () => {
    expect(states.get("parked", "qualifiedName")).toEqualRuby(parked);
  });

  it("should index by string qualified name", () => {
    expect(states.get("parked", "qualifiedName")).toEqualRuby(parked);
  });

  it("should index by value", () => {
    expect(states.get("parked", "value")).toEqualRuby(parked);
  });

  it("should not match if value does not match", () => {
    expect(states.matches(object, "parked")).toBeFalsy();
    expect(states.matches(object, "idling")).toBeFalsy();
  });

  it("should match if value matches", () => {
    expect(states.matches(object, null)).toBeTruthy();
  });

  it("raise exception if matching invalid state", () => {
    expect(() => {
      states.matches(object, "invalid");
    }).toThrow(IndexError);
  });

  it("should find state for object if value is known", () => {
    object.state = "parked";
    expect(states.match(object)).toEqualRuby(parked);
  });

  it("should find bang state for object if value is known", () => {
    object.state = "parked";
    expect(states.matchBang(object)).toEqualRuby(parked);
  });

  it("should not find state for object with unknown value", () => {
    object.state = "invalid";
    expect(states.match(object)).toBeNull();
  });

  it("should raise exception if finding bang state for object with unknown value", async () => {
    object.state = "invalid";
    const exception: any = await assertRaises(ArgumentError, () => {
      states.matchBang(object);
    });
    expect(exception.message).toEqual('"invalid" is not a known state value');
  });
});
