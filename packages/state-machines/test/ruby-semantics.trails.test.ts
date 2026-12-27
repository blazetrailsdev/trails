import { afterEach, describe, expect, it } from "vitest";
import "./test-helper.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Method } from "@blazetrails/ruby-compat/method";
import { STRING_METHOD_TABLE } from "@blazetrails/ruby-compat/string/method-table";
import { Branch } from "@blazetrails/state-machines/branch";
import { EvalHelpers } from "@blazetrails/state-machines/eval-helpers";
import { Event } from "@blazetrails/state-machines/event";
import { Machine } from "@blazetrails/state-machines/machine";
import { NodeCollection } from "@blazetrails/state-machines/node-collection";
import { Transition } from "@blazetrails/state-machines/transition";
import { newClass } from "./support/new-class.js";

const { evaluateMethod, evaluateMethodWithEventArgs } = EvalHelpers;

describe("transition requirements", () => {
  it.each(["on", "exceptOn"])("refuses %s beside explicit states", (key) => {
    const machine: any = new Machine(newClass());
    const event: any = new Event(machine, "ignite");
    expect(() => event.transition({ from: "parked", to: "idling", [key]: "x" })).toThrow(
      ArgumentError,
    );
    expect(() => event.transition({ from: "parked", [key]: "x" })).toThrow(ArgumentError);
    expect(event.branches).toEqual([]);
  });

  it("accepts a state named on", () => {
    const machine: any = new Machine(newClass());
    const event: any = new Event(machine, "toggle");
    event.transition({ on: "off", off: "on" });
    expect(event.knownStates).toEqual(["on", "off"]);
  });
});

describe("a false guard", () => {
  it.each(["if", "unless"])("%s: false is no guard", async (key) => {
    const branch: any = new Branch({}, { [key]: false });
    expect(await branch.matches({})).toBe(true);
  });
});

describe("arity", () => {
  const object = {};
  const block = (): unknown => null;

  it("keeps the object for a proc with an optional parameter and a block", () => {
    const proc = (target: any, extra: any = null, last: any = null): any => [target, extra, last];
    expect(evaluateMethod(object, proc, [], block)).toEqual([object, block, null]);
  });

  it("reads the arity of a bound function", () => {
    const around = function (this: any, target: any, given: any): any {
      return [target, given];
    }.bind(null);
    expect(evaluateMethod(object, around, [1], block)).toEqual([object, block]);
  });

  it("gives a method only the arguments its arity takes", () => {
    const seen: any[] = [];
    const variadic = Object.defineProperty((...args: any[]) => seen.push(args), "arity", {
      value: () => 1,
    });
    evaluateMethodWithEventArgs(object, new Method(null, "call", variadic), [1, 2]);
    evaluateMethodWithEventArgs(object, (a: any, b: any) => seen.push([a, b]), [1, 2]);
    evaluateMethodWithEventArgs(object, (...args: any[]) => seen.push(args), [1, 2]);
    expect(seen).toEqual([[object], [object, 1], [object, 1, 2]]);
  });
});

describe("values that answer their own protocol", () => {
  afterEach(() => {
    delete (STRING_METHOD_TABLE as any).pluralize;
  });

  it("compares the objects of two transitions with ==", () => {
    const klass: any = newClass();
    const machine: any = new Machine(klass);
    machine.state("parked", "idling");
    machine.event("ignite");
    klass.prototype.equals = () => true;
    const transition = (): any =>
      new Transition(new klass(), machine, "ignite", "parked", "idling");
    expect(transition().equals(transition())).toBe(true);
  });

  it("initializes a state held in an empty Set", () => {
    const klass: any = newClass();
    const machine: any = new Machine(klass, { initial: "parked" });
    const object: any = new klass();
    for (const [value, expected] of [
      [new Set(), true],
      [new Set([1]), false],
      [0, false],
      [new Date(0), false],
    ]) {
      object.state = value;
      expect(machine.isInitializeState(object)).toBe(expected);
    }
  });

  it("indexes no string keys for an explicit null", () => {
    const collection: any = new NodeCollection(new Machine(newClass()), {
      stringKeys: null as never,
    });
    expect(Object.keys(collection._indices)).toEqual(["name"]);
  });

  it("names a subclass in inspect", () => {
    class CustomEvent extends Event {}
    const event: any = new CustomEvent(new Machine(newClass()), "ignite");
    expect(event.inspect()).toBe("#<CustomEvent name=:ignite transitions=[]>");
  });

  it("pluralizes a scope name with the String#pluralize of the application", () => {
    const machine: any = new Machine(newClass());
    expect(machine.pluralize("status")).toBe("statuss");
    STRING_METHOD_TABLE.pluralize = () => "statuses";
    expect(machine.pluralize("status")).toBe("statuses");
  });

  it("refuses an option the default renderer does not take", () => {
    const machine: any = new Machine(newClass());
    expect(() => machine.draw({ format: "png" })).toThrow("unknown keyword: :format");
  });

  it("names a conflicting module by its name", () => {
    const machine: any = new Machine(newClass());
    const message = (module: object): string =>
      machine.methodConflictMessage("instance", "ignite", module);
    expect(message({ name: "Ignition" })).toContain("already defined in Ignition,");
    expect(message({ toString: () => "the ignition" })).toContain("defined in the ignition,");
    expect(message({})).toMatch(/already defined in #<Module:0x\w+>,/);
  });
});
