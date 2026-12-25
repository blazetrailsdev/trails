import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { classModule, include, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { Base } from "@blazetrails/state-machines/integrations/base";
import { captureStderr, restoreStderr } from "../../support/stderr.js";
import { Integrations } from "@blazetrails/state-machines/integrations";
import { Machine } from "@blazetrails/state-machines/machine";
import {
  rbModAttrReader,
  rbModAttrWriter,
  rbModDefineMethod,
  rbSingletonClass,
} from "@blazetrails/ruby-compat/object";

describe("MachineWithConflictingHelpersAfterDefinitionTest", () => {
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
  let klass: any;
  let machine: any;
  let object: any;
  let stderr: any;

  beforeEach(() => {
    stderr = captureStderr();
    Integrations.register(Custom);
    klass = class {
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
      get stateName() {
        return "parked";
      }
      get humanStateName() {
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
    machine = new Machine(klass, { integration: "custom" });
    machine.state("parked", "idling");
    machine.event("ignite");
    object = new klass();
  });

  afterEach(() => {
    restoreStderr();
    Integrations.reset();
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
    expect(object.stateName).toEqual("parked");
  });

  it("should not redefine attribute human name reader", () => {
    expect(object.humanStateName).toEqual("parked");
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

  it("should allow super chaining", async () => {
    rbModDefineMethod(
      rbSingletonClass(klass),
      "withState",
      function withState(this: any, ...states: any[]) {
        return rbCallSuper(this, withState, ...states);
      },
    );
    rbModDefineMethod(
      rbSingletonClass(klass),
      "withStates",
      function withStates(this: any, ...states: any[]) {
        return rbCallSuper(this, withStates, ...states);
      },
    );
    rbModDefineMethod(
      rbSingletonClass(klass),
      "withoutState",
      function withoutState(this: any, ...states: any[]) {
        return rbCallSuper(this, withoutState, ...states);
      },
    );
    rbModDefineMethod(
      rbSingletonClass(klass),
      "withoutStates",
      function withoutStates(this: any, ...states: any[]) {
        return rbCallSuper(this, withoutStates, ...states);
      },
    );
    rbModDefineMethod(
      rbSingletonClass(klass),
      "humanStateName",
      function humanStateName(this: any, state: any) {
        return rbCallSuper(this, humanStateName, state);
      },
    );
    rbModDefineMethod(
      rbSingletonClass(klass),
      "humanStateEventName",
      function humanStateEventName(this: any, event: any) {
        return rbCallSuper(this, humanStateEventName, event);
      },
    );
    rbModAttrReader(klass, "status");
    rbModAttrWriter(klass, "status");
    rbModDefineMethod(klass, "state", {
      get: function reader(this: any) {
        return rbCallSuper(this, reader);
      },
      set: function writer(this: any, value: any) {
        rbCallSuper(this, writer, value);
      },
    });
    rbModDefineMethod(klass, "isState", function isState(this: any, state: any) {
      return rbCallSuper(this, isState, state);
    });
    rbModDefineMethod(klass, "stateName", {
      get: function stateName(this: any) {
        return rbCallSuper(this, stateName);
      },
    });
    rbModDefineMethod(klass, "humanStateName", {
      get: function humanStateName(this: any) {
        return rbCallSuper(this, humanStateName);
      },
    });
    rbModDefineMethod(klass, "stateEvents", function stateEvents(this: any) {
      return rbCallSuper(this, stateEvents);
    });
    rbModDefineMethod(klass, "stateTransitions", function stateTransitions(this: any) {
      return rbCallSuper(this, stateTransitions);
    });
    rbModDefineMethod(klass, "statePaths", function statePaths(this: any) {
      return rbCallSuper(this, statePaths);
    });
    rbModDefineMethod(klass, "fireStateEvent", function fireStateEvent(this: any, event: any) {
      return rbCallSuper(this, fireStateEvent, event);
    });
    expect(klass.withState()).toHaveLength(0);
    expect(klass.withStates()).toHaveLength(0);
    expect(klass.withoutState()).toHaveLength(0);
    expect(klass.withoutStates()).toHaveLength(0);
    expect(klass.humanStateName("parked")).toEqual("parked");
    expect(klass.humanStateEventName("ignite")).toEqual("ignite");
    expect(object.state).toBeNull();
    object.state = "idling";
    expect(object.state).toEqual("idling");
    expect(object.status).toBeNull();
    expect(object.isState("parked")).toBeFalsy();
    expect(object.stateName).toEqual("idling");
    expect(object.humanStateName).toEqual("idling");
    expect(await object.stateEvents()).toHaveLength(0);
    expect(await object.stateTransitions()).toHaveLength(0);
    expect(await object.statePaths()).toHaveLength(0);
    expect(await object.fireStateEvent("ignite")).toBeFalsy();
  });

  it("should not output warning", () => {
    expect(stderr.string()).toEqual("");
  });
});
