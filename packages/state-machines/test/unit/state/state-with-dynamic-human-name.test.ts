import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { State } from "@blazetrails/state-machines/state";

describe("StateWithDynamicHumanNameTest", () => {
  let klass: any;
  let machine: any;
  let state: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.states.append(
      (state = new State(machine, "parked", {
        // @ts-expect-error invalid on purpose
        humanName: (_state: any, object: any) => ["stopped", object],
      })),
    );
  });

  it("should use custom human name", () => {
    const [humanName, localKlass]: any = state.humanName();
    expect(humanName).toEqual("stopped");
    expect(localKlass).toEqualRuby(klass);
  });

  it("should allow custom class to be passed through", () => {
    const [humanName, klass]: any = state.humanName(1);
    expect(humanName).toEqual("stopped");
    expect(klass).toEqual(1);
  });

  it("should not cache value", () => {
    expect(state.humanName()).not.toBe(state.humanName());
  });
});
