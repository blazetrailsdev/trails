import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";

describe("StateMachineTest", () => {
  let klass: any;

  beforeEach(() => {
    klass = newClass();
  });

  it("should allow state machines on any class", () => {
    expect(klass).toRespondTo("stateMachine");
  });

  it("should evaluate block within machine context", () => {
    let responded: any = false;
    klass.stateMachine("state", (machine: any) => (responded = rbObjRespondTo(machine, "event")));
    expect(responded).toBeTruthy();
  });
});
