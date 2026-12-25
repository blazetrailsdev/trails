import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { rbModAncestors } from "@blazetrails/ruby-compat/include";
import { State } from "@blazetrails/state-machines/state";

describe("StateWithInvalidMethodCallTest", () => {
  let klass: any;
  let machine: any;
  let ancestors: any;
  let state: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    ancestors = rbModAncestors(klass);
    machine.states.append((state = new State(machine, "idling")));
    state.context((state: any) =>
      state.defineMethod("speed", function (this: any) {
        return 0;
      }),
    );
    object = new klass();
  });

  it("should call method missing arg", () => {
    expect(state.call(object, "invalid", { methodMissing: () => 1 })).toEqual(1);
  });
});
