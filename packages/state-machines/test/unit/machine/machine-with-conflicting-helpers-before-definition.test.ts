import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { classModule, include } from "@blazetrails/ruby-compat/include";
import { Base } from "@blazetrails/state-machines/integrations/base";
import { captureStderr, restoreStderr } from "../../support/stderr.js";
import { Integrations } from "@blazetrails/state-machines/integrations";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { rbModToS } from "@blazetrails/ruby-compat/object";
import { rbObjMethod } from "@blazetrails/ruby-compat/method";

describe("MachineWithConflictingHelpersBeforeDefinitionTest", () => {
  class Custom {
    static readonly [classModule] = true;
    createWithScope(_name: any) {
      return (_klass: any, _values: any) => [];
    }
    createWithoutScope(_name: any) {
      return (_klass: any, _values: any) => [];
    }
  }
  include(Custom, Base);
  let superclass: any;
  let klass: any;
  let machine: any;
  let object: any;
  let stderr: any;

  beforeEach(() => {
    stderr = captureStderr();
    Integrations.register(Custom);
    superclass = class {
      [key: string]: any;
      status: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
      static withState() {
        return "with_state";
      }
      static withStates() {
        return "with_states";
      }
      static withoutState() {
        return "without_state";
      }
      static withoutStates() {
        return "without_states";
      }
      static humanStateName() {
        return "human_state_name";
      }
      static humanStateEventName() {
        return "human_state_event_name";
      }
      get state() {
        return "parked";
      }
      set state(value: any) {
        this.status = value;
      }
      isState() {
        return true;
      }
      stateName() {
        return "parked";
      }
      humanStateName() {
        return "parked";
      }
      stateEvents() {
        return ["ignite"];
      }
      stateTransitions() {
        return [{ parked: "idling" }];
      }
      statePaths() {
        return [[{ parked: "idling" }]];
      }
      fireStateEvent() {
        return true;
      }
    };
    klass = newClass(superclass);
    machine = new Machine(klass, { integration: "custom" });
    machine.state("parked", "idling");
    machine.event("ignite");
    object = new klass();
  });

  afterEach(() => {
    restoreStderr();
  });

  it("should not redefine singular with scope", () => {
    expect(klass.withState()).toEqual("with_state");
  });

  it("should not redefine plural with scope", () => {
    expect(klass.withStates()).toEqual("with_states");
  });

  it("should not redefine singular without scope", () => {
    expect(klass.withoutState()).toEqual("without_state");
  });

  it("should not redefine plural without scope", () => {
    expect(klass.withoutStates()).toEqual("without_states");
  });

  it("should not redefine human attribute name reader", () => {
    expect(klass.humanStateName()).toEqual("human_state_name");
  });

  it("should not redefine human event name reader", () => {
    expect(klass.humanStateEventName()).toEqual("human_state_event_name");
  });

  it("should not redefine attribute reader", () => {
    expect(object.state).toEqual("parked");
  });

  it("should not redefine attribute writer", () => {
    object.state = "parked";
    expect(object.status).toEqual("parked");
  });

  it("should not define attribute predicate", () => {
    expect(object.isState()).toBeTruthy();
  });

  it("should not redefine attribute name reader", () => {
    expect(object.stateName()).toEqual("parked");
  });

  it("should not redefine attribute human name reader", () => {
    expect(object.humanStateName()).toEqual("parked");
  });

  it("should not redefine attribute events reader", async () => {
    expect(await object.stateEvents()).toEqual(["ignite"]);
  });

  it("should not redefine attribute transitions reader", async () => {
    expect(await object.stateTransitions()).toEqual([{ parked: "idling" }]);
  });

  it("should not redefine attribute paths reader", async () => {
    expect(await object.statePaths()).toEqual([[{ parked: "idling" }]]);
  });

  it("should not redefine event runner", async () => {
    expect(await object.fireStateEvent()).toBeTruthy();
  });

  it("should output warning", () => {
    const expected: any = [
      ["Instance", "stateEvents"],
      ["Instance", "stateTransitions"],
      ["Instance", "fireStateEvent"],
      ["Instance", "statePaths"],
      ["Class", "humanStateName"],
      ["Class", "humanStateEventName"],
      ["Instance", "stateName"],
      ["Instance", "humanStateName"],
      ["Class", "withState"],
      ["Class", "withStates"],
      ["Class", "withoutState"],
      ["Class", "withoutStates"],
    ]
      .map(([scope, method]) => {
        const target = scope === "Class" ? superclass : superclass.prototype;
        const location = rbObjMethod(target, method).sourceLocation()!.join(":");
        return `${scope} method "${method}" is already defined in ${rbModToS(superclass)} at ${location}, use generic helper instead or set StateMachines::Machine.ignore_method_conflicts = true. Defining :state state machine on ${rbModToS(klass)}.\n`;
      })
      .join("");
    expect(stderr.string()).toEqualRuby(expected);
  });
});
