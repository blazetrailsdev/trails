import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { State } from "@blazetrails/state-machines/state";
import { rbObjDup } from "@blazetrails/ruby-compat/include";

describe("StateAfterBeingCopiedTest", () => {
  let machine: any;
  let state: any;
  let copiedState: any;

  beforeEach(() => {
    machine = new Machine(newClass());
    machine.states.append((state = new State(machine, "parked")));
    copiedState = rbObjDup(state);
  });

  it("should not have the context", () => {
    let stateContext: any = null;
    state.context((state: any) => (stateContext = state));
    let copiedStateContext: any = null;
    copiedState.context((state: any) => (copiedStateContext = state));
    expect(copiedStateContext).not.toBe(stateContext);
  });
});
