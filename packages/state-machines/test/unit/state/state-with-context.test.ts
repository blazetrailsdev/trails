import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { rbModAncestors } from "@blazetrails/ruby-compat/include";
import { State } from "@blazetrails/state-machines/state";
import { rbModMethodDefined, rbObjId } from "@blazetrails/ruby-compat/object";

describe("StateWithContextTest", () => {
  let klass: any;
  let machine: any;
  let ancestors: any;
  let state: any;
  let result: any;
  let context: any;
  let speedMethod: any;
  let rpmMethod: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    ancestors = rbModAncestors(klass);
    machine.states.append((state = new State(machine, "idling")));
    let localContext: any = null;
    let localSpeedMethod: any = null;
    let localRpmMethod: any = null;
    result = state.context((state: any) => {
      localContext = state;
      state.defineMethod("speed", function (this: any) {
        return 0;
      });
      localSpeedMethod = state.table.speed;
      state.defineMethod("rpm", function (this: any) {
        return 1000;
      });
      localRpmMethod = state.table.rpm;
    });
    context = localContext;
    speedMethod = localSpeedMethod;
    rpmMethod = localRpmMethod;
  });

  it("should return true", () => {
    expect(result).toBeTruthy();
  });

  it("should include new module in owner class", () => {
    expect(rbModAncestors(klass)).not.toEqual(ancestors);
    expect(rbModAncestors(klass).filter((ancestor: any) => !ancestors.includes(ancestor))).toEqual([
      context.table,
    ]);
  });

  it("should define each context method in owner class", () => {
    for (const method of ["speed", "rpm"]) {
      expect(rbModMethodDefined(klass, method)).toBeTruthy();
    }
  });

  it("should define aliased context method in owner class", () => {
    for (const method of ["speed", "rpm"]) {
      expect(
        rbModMethodDefined(klass, `__state_idling_${method}_${rbObjId(context)}__`),
      ).toBeTruthy();
    }
  });

  it("should not use context methods as owner class methods", () => {
    expect(state.contextMethods.speed).not.toEqualRuby(speedMethod);
    expect(state.contextMethods.rpm).not.toEqualRuby(rpmMethod);
  });

  it("should use context methods as aliased owner class methods", () => {
    expect(state.contextMethods[`__state_idling_speed_${rbObjId(context)}__`]).toEqualRuby(
      speedMethod,
    );
    expect(state.contextMethods[`__state_idling_rpm_${rbObjId(context)}__`]).toEqualRuby(rpmMethod);
  });
});
