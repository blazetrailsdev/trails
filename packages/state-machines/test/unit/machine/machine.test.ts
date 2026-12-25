import { describe, expect, it } from "vitest";
import "../../test-helper.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { AllMatcher, LoopbackMatcher } from "@blazetrails/state-machines/matcher";

describe("MachineTest", () => {
  it("should raise exception if invalid option specified", () => {
    expect(() => {
      new Machine(newClass(), { invalid: true });
    }).toThrow(ArgumentError);
  });

  it("should not raise exception if custom messages specified", () => {
    new Machine(newClass(), { messages: { invalidTransition: "custom" } });
  });

  it("should evaluate a block during initialization", () => {
    let called: any = true;
    new Machine(newClass(), (machine: any) => (called = rbObjRespondTo(machine, "event")));
    expect(called).toBeTruthy();
  });

  it("should provide matcher helpers during initialization", () => {
    let matchers: any = [];
    new Machine(
      newClass(),
      (machine: any) => (matchers = [machine.all, machine.any, machine.same]),
    );
    expect(matchers).toEqualRuby([
      AllMatcher.instance(),
      AllMatcher.instance(),
      LoopbackMatcher.instance(),
    ]);
  });
});
