/* eslint-disable @typescript-eslint/no-explicit-any */
import { rbProcLocation } from "@blazetrails/ruby-compat/method";
import { beforeEach, describe, expect, it } from "vitest";
import { StateMachine } from "../../lib/aasm.js";
import { Event } from "../../lib/core/event.js";
import { Foo } from "../models/foo.js";
import { ParametrisedEvent } from "../models/parametrised-event.js";
import { ThisNameBetterNotBeInUse } from "../models/this-name-better-not-be-in-use.js";
import { double } from "../support/double.js";
import "../support/receive.js";
import "../test-helper.js";

describe("adding an event", () => {
  let stateMachine: any;
  beforeEach(() => {
    stateMachine = new StateMachine("name");
  });
  let event: any;
  beforeEach(() => {
    event = new Event("close_order", stateMachine, { success: "successCallback" }, (event) => {
      event.before("beforeCallback");
      event.after("afterCallback");
      event.transitions({
        to: "closed",
        from: ["open", "received"],
        success: ["transitionSuccessCallback"],
      });
    });
  });

  it("should set the name", async () => {
    expect(event.name).toBe("close_order");
  });

  it("should set the success callback", async () => {
    expect(event.options.success).toBe("successCallback");
  });

  it("should set the after callback", async () => {
    expect(event.options.after).toEqual(["afterCallback"]);
  });

  it("should set the before callback", async () => {
    expect(event.options.before).toEqual(["beforeCallback"]);
  });

  it("should create transitions", async () => {
    const transitions: any = event.transitions();
    expect(transitions[0].from).toBe("open");
    expect(transitions[0].to).toBe("closed");
    expect(transitions[1].from).toBe("received");
    expect(transitions[1].to).toBe("closed");
  });
});

describe("transition inspection", () => {
  let stateMachine: any;
  beforeEach(() => {
    stateMachine = new StateMachine("name");
  });
  let event: any;
  beforeEach(() => {
    event = new Event("run", stateMachine, {}, (event) => {
      event.transitions({ to: "running", from: "sleeping" });
    });
  });

  it("should support inspecting transitions from other states", async () => {
    expect(event.transitionsFromState("sleeping").map((t: any) => t.to)).toEqual(["running"]);
    expect(event.isTransitionsFromState("sleeping")).toBeTruthy();

    expect(event.transitionsFromState("cleaning").map((t: any) => t.to)).toEqual([]);
    expect(event.isTransitionsFromState("cleaning")).toBeFalsy();
  });

  it("should support inspecting transitions to other states", async () => {
    expect(event.transitionsToState("running").map((t: any) => t.from)).toEqual(["sleeping"]);
    expect(event.isTransitionsToState("running")).toBeTruthy();

    expect(event.transitionsToState("cleaning").map((t: any) => t.to)).toEqual([]);
    expect(event.isTransitionsToState("cleaning")).toBeFalsy();
  });
});

describe("transition inspection without from", () => {
  let stateMachine: any;
  beforeEach(() => {
    stateMachine = new StateMachine("name");
  });
  let event: any;
  beforeEach(() => {
    event = new Event("run", stateMachine, {}, (event) => {
      event.transitions({ to: "running" });
    });
  });

  it("should support inspecting transitions from other states", async () => {
    expect(event.transitionsFromState("sleeping").map((t: any) => t.to)).toEqual(["running"]);
    expect(event.isTransitionsFromState("sleeping")).toBeTruthy();

    expect(event.transitionsFromState("cleaning").map((t: any) => t.to)).toEqual(["running"]);
    expect(event.isTransitionsFromState("cleaning")).toBeTruthy();
  });
});

describe("firing an event", () => {
  let stateMachine: any;
  beforeEach(() => {
    stateMachine = new StateMachine("name");
  });

  it("should return nil if the transitions are empty", async () => {
    const obj: any = double({ aasm: { currentState: "open" } });

    const event: any = new Event("event", stateMachine);
    expect(await event.fire(obj)).toBeNull();
  });

  it("should return the state of the first matching transition it finds", async () => {
    const event: any = new Event("event", stateMachine, {}, (event) => {
      event.transitions({ to: "closed", from: ["open", "received"] });
    });

    const obj: any = double({ aasm: { currentState: "open" } });

    expect(await event.fire(obj)).toBe("closed");
  });

  it("should call the guard with the params passed in", async () => {
    const event: any = new Event("event", stateMachine, {}, (event) => {
      event.transitions({ to: "closed", from: ["open", "received"], guard: "guardFn" });
    });

    const obj: any = double({ aasm: { currentState: "open" } });
    expect(obj).toReceive("guardFn", { with: ["arg1", "arg2"], returns: true });

    expect(await event.fire(obj, {}, "arg1", "arg2")).toBe("closed");
  });

  describe("when given a guard proc", () => {
    it("should have access to callback failures in the transitions", async () => {
      const guard = () => 1 + 1 === (3 as number);
      const event: any = new Event("graduate", stateMachine, {}, (event) => {
        event.transitions({ to: "alumni", from: ["student", "applicant"], guard });
      });
      const obj: any = double({ aasm: { currentState: "student" } });

      await event.fire(obj, {});
      expect(event.failedCallbacks).toEqual([rbProcLocation(guard)!.join("#")]);
    });
  });

  describe("when given a guard symbol", () => {
    it("should have access to callback failures in the transitions", async () => {
      const event: any = new Event("graduate", stateMachine, {}, (event) => {
        event.transitions({ to: "alumni", from: ["student", "applicant"], guard: "isPaidTuition" });
      });

      const obj: any = double({ aasm: { currentState: "student" } });
      obj.isPaidTuition = () => false;

      await event.fire(obj, {});
      expect(event.failedCallbacks).toEqual(["isPaidTuition"]);
    });
  });
});

describe("should fire callbacks", () => {
  describe("success", () => {
    it("if it's a symbol", async () => {
      ThisNameBetterNotBeInUse.aasm((aasm) => {
        aasm.event("with_symbol", { success: "symbolSuccessCallback" }, (event) => {
          event.transitions({ to: "symbol", from: ["initial"] });
        });
      });

      const model: any = new ThisNameBetterNotBeInUse();
      expect(model).toReceive("symbolSuccessCallback");
      await model.withSymbolBang();
    });

    it("if it's a string", async () => {
      ThisNameBetterNotBeInUse.aasm((aasm) => {
        aasm.event("with_string", { success: "stringSuccessCallback" }, (event) => {
          event.transitions({ to: "string", from: ["initial"] });
        });
      });

      const model: any = new ThisNameBetterNotBeInUse();
      expect(model).toReceive("stringSuccessCallback");
      await model.withStringBang();
    });

    it("if passed an array of strings and/or symbols", async () => {
      ThisNameBetterNotBeInUse.aasm((aasm) => {
        aasm.event("with_array", { success: ["successCallback1", "successCallback2"] }, (event) => {
          event.transitions({ to: "array", from: ["initial"] });
        });
      });

      const model: any = new ThisNameBetterNotBeInUse();
      expect(model).toReceive("successCallback1");
      expect(model).toReceive("successCallback2");
      await model.withArrayBang();
    });

    it("if passed an array of strings and/or symbols and/or procs", async () => {
      ThisNameBetterNotBeInUse.aasm((aasm) => {
        aasm.event(
          "with_array_including_procs",
          {
            success: ["successCallback1", "successCallback2", (r: any) => r.procSuccessCallback()],
          },
          (event) => {
            event.transitions({ to: "array", from: ["initial"] });
          },
        );
      });

      const model: any = new ThisNameBetterNotBeInUse();
      expect(model).toReceive("successCallback1");
      expect(model).toReceive("successCallback2");
      expect(model).toReceive("procSuccessCallback");
      await model.withArrayIncludingProcsBang();
    });

    it("if it's a proc", async () => {
      ThisNameBetterNotBeInUse.aasm((aasm) => {
        aasm.event("with_proc", { success: (r: any) => r.procSuccessCallback() }, (event) => {
          event.transitions({ to: "proc", from: ["initial"] });
        });
      });

      const model: any = new ThisNameBetterNotBeInUse();
      expect(model).toReceive("procSuccessCallback");
      await model.withProcBang();
    });
  });

  describe("after", () => {
    it("if they set different ways", async () => {
      ThisNameBetterNotBeInUse.aasm((aasm) => {
        aasm.event("with_afters", { after: "doOneThingAfter" }, (event) => {
          event.after((r: any) => r.doAnotherThingAfterToo());
          event.after((r: any) => r.doThirdThingAtLast());
          event.transitions({ to: "proc", from: ["initial"] });
        });
      });

      const model: any = new ThisNameBetterNotBeInUse();
      expect(model).toReceive("doOneThingAfter", { ordered: true });
      expect(model).toReceive("doAnotherThingAfterToo", { ordered: true });
      expect(model).toReceive("doThirdThingAtLast", { ordered: true });
      await model.withAftersBang();
    });
  });

  describe("before", () => {
    it("if it's a proc", async () => {
      ThisNameBetterNotBeInUse.aasm((aasm) => {
        aasm.event("before_as_proc", (event) => {
          event.before((r: any) => r.doSomethingBefore());
          event.transitions({ to: "proc", from: ["initial"] });
        });
      });

      const model: any = new ThisNameBetterNotBeInUse();
      expect(model).toReceive("doSomethingBefore");
      await model.beforeAsProcBang();
    });
  });

  it("in right order", async () => {
    ThisNameBetterNotBeInUse.aasm((aasm) => {
      aasm.event("in_right_order", { after: "doSomethingAfter" }, (event) => {
        event.before((r: any) => r.doSomethingBefore());
        event.transitions({ to: "proc", from: ["initial"] });
      });
    });

    const model: any = new ThisNameBetterNotBeInUse();
    expect(model).toReceive("doSomethingBefore", { ordered: true });
    expect(model).toReceive("doSomethingAfter", { ordered: true });
    await model.inRightOrderBang();
  });
});

describe("current event", () => {
  let pe: any;
  beforeEach(() => {
    pe = new ParametrisedEvent();
  });

  it("if no event has been triggered", async () => {
    expect(pe.aasm().currentEvent).toBeNull();
  });

  it("if a event has been triggered", async () => {
    await pe.wakeup();
    expect(pe.aasm().currentEvent).toBe("wakeup");
  });

  it("if no event has been triggered", async () => {
    await pe.wakeupBang();
    expect(pe.aasm().currentEvent).toBe("wakeup!");
  });

  describe("when calling events with fire/fire!", () => {
    describe("fire", () => {
      it("should populate aasm.current_event and transition (sleeping to showering)", async () => {
        await pe.aasm().fire("wakeup");
        expect(pe.aasm().currentEvent).toBe("wakeup");
        expect(pe.aasm().currentState).toBe("showering");
      });

      it("should allow event names as strings", async () => {
        await pe.aasm().fire("wakeup");
        expect(pe.aasm().currentEvent).toBe("wakeup");
        expect(pe.aasm().currentState).toBe("showering");
      });
    });

    describe("fire!", () => {
      it("should populate aasm.current_event and transition (sleeping to showering)", async () => {
        await pe.aasm().fireBang("wakeup");
        expect(pe.aasm().currentEvent).toBe("wakeup!");
        expect(pe.aasm().currentState).toBe("showering");
      });

      it("should allow event names as strings", async () => {
        await pe.aasm().fireBang("wakeup");
        expect(pe.aasm().currentEvent).toBe("wakeup!");
        expect(pe.aasm().currentState).toBe("showering");
      });
    });
  });
});

describe("parametrised events", () => {
  let pe: any;
  beforeEach(() => {
    pe = new ParametrisedEvent();
  });

  it("should transition to specified next state (sleeping to showering)", async () => {
    await pe.wakeupBang("showering");
    expect(pe.aasm().currentState).toBe("showering");
  });

  it("should transition to specified next state (sleeping to working)", async () => {
    await pe.wakeupBang("working");
    expect(pe.aasm().currentState).toBe("working");
  });

  it("should transition to default (first or showering) state", async () => {
    await pe.wakeupBang();
    expect(pe.aasm().currentState).toBe("showering");
  });

  it("should transition to default state when :after transition invoked", async () => {
    await pe.dressBang("purple", "dressy");
    expect(pe.aasm().currentState).toBe("working");
  });

  it("should call :after transition method with args", async () => {
    await pe.wakeupBang("showering");
    expect(pe).toReceive("wearClothes", { with: ["blue", "jeans"] });
    await pe.dressBang("working", "blue", "jeans");
  });

  it("should call :after transition method if arg is nil", async () => {
    const dryer: any = null;
    expect(pe).toReceive("wetHair", { with: [dryer] });
    await pe.showerBang(dryer);
  });

  it("should call :after transition proc", async () => {
    await pe.wakeupBang("showering");
    expect(pe).toReceive("wearClothes", { with: ["purple", "slacks"] });
    await pe.dressBang("dating", "purple", "slacks");
  });

  it("should call :after transition with an array of methods", async () => {
    await pe.wakeupBang("showering");
    expect(pe).toReceive("conditionHair");
    expect(pe).toReceive("fixHair");
    await pe.dressBang("prettying_up");
  });

  it("should call :success transition method with args", async () => {
    await pe.wakeupBang("showering");
    expect(pe).toReceive("wearMakeup", { with: ["foundation", "SPF"] });
    await pe.dressBang("working", "foundation", "SPF");
  });

  it("should call :success transition method if arg is nil", async () => {
    const shirtColor: any = null;
    expect(pe).toReceive("wearClothes", { with: [shirtColor] });
    await pe.showerBang(shirtColor);
  });

  it("should call :success transition proc", async () => {
    await pe.wakeupBang("showering");
    expect(pe).toReceive("wearMakeup", { with: ["purple", "slacks"] });
    await pe.dressBang("dating", "purple", "slacks");
  });

  it("should call :success transition with an array of methods", async () => {
    await pe.wakeupBang("showering");
    expect(pe).toReceive("touchUpHair");
    await pe.dressBang("prettying_up");
  });
});

describe("event firing without persistence", () => {
  it("should attempt to persist if aasm_write_state is defined", async () => {
    const foo: any = new Foo();
    foo.aasmWriteState = () => null;
    expect(foo.isOpen()).toBeTruthy();

    expect(foo).toReceive("aasmWriteStateWithoutPersistence");
    await foo.close();
  });
});
