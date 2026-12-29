/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { InstanceBase, InvalidTransition, StateMachine } from "../../lib/aasm.js";
import { Event } from "../../lib/core/event.js";
import { Transition } from "../../lib/core/transition.js";
import { ProcessWithNewDsl } from "../models/process-with-new-dsl.js";
import { Silencer } from "../models/silencer.js";
import { SubClassing } from "../models/sub-classing.js";
import { double } from "../support/double.js";
import "../support/receive.js";
import "../test-helper.js";

describe("transitions", () => {
  it("should raise an exception when whiny", async () => {
    const process: any = new ProcessWithNewDsl();
    const stop = process.stopBang();
    await expect(stop).rejects.toThrow();
    const err = await stop.catch((e: unknown) => e);
    expect(err.constructor).toBe(InvalidTransition);
    expect(err.message).toBe("Event 'stop' cannot transition from 'sleeping'.");
    expect(err.object).toBe(process);
    expect(err.eventName).toBe("stop");
    expect(process.isSleeping()).toBeTruthy();
  });

  it("should not raise an exception when not whiny", async () => {
    const silencer: any = new Silencer();
    expect(await silencer.smileBang()).toBeFalsy();
    expect(silencer.isSilent()).toBeTruthy();
  });

  it("should not raise an exception when superclass not whiny", async () => {
    const sub: any = new SubClassing();
    expect(await sub.smileBang()).toBeFalsy();
    expect(sub.isSilent()).toBeTruthy();
  });

  it("should not raise an exception when from is nil even if whiny", async () => {
    const silencer: any = new Silencer();
    expect(await silencer.smileAnyBang()).toBeTruthy();
    expect(silencer.isSmiling()).toBeTruthy();
  });

  it("should call the block on success", async () => {
    const silencer: any = new Silencer();
    let success = false;
    await expect(() =>
      silencer.smileAnyBang(() => {
        success = true;
      }),
    ).toChange(() => success, { to: true });
  });

  it("should not call the block on failure", async () => {
    const silencer: any = new Silencer();
    let success = false;
    await expect(() =>
      silencer.smileBang(() => {
        success = true;
      }),
    ).not.toChange(() => success);
  });
});

let event: any;

function useEvent(): void {
  beforeEach(() => {
    event = new Event("event", new StateMachine("name"));
  });
}

describe("AASM::Core::Transition", () => {
  useEvent();

  it("should set from, to, and opts attr readers", () => {
    const opts = { from: "foo", to: "bar", guard: "g" };
    const st = new Transition(event, opts);

    expect(st.from).toBe(opts.from);
    expect(st.to).toBe(opts.to);
    expect(st.opts).toEqual(opts);
  });

  it("should set on_transition with deprecation warning", async () => {
    const opts: any = { from: "foo", to: "bar" };
    let st!: Transition;
    await expect(() => {
      st = new Transition(event, opts, (transition) => {
        transition.guard("gg");
        transition.onTransition("afterCallback");
      });
    }).toOutput("[DEPRECATION] :on_transition is deprecated, use :after instead\n", "stderr");

    expect(st.opts.after).toEqual(["afterCallback"]);
  });

  it("should set after, guard and success from dsl", () => {
    const opts = { from: "foo", to: "bar", guard: "g" };
    const st = new Transition(event, opts, (transition) => {
      transition.guard("gg");
      transition.after("afterCallback");
      transition.success("afterPersist");
    });

    expect(st.opts.guard).toEqual(["g", "gg"]);
    expect(st.opts.after).toEqual(["afterCallback"]);
    expect(st.opts.success).toEqual(["afterPersist"]);
  });

  it("should pass equality check if from and to are the same", () => {
    const opts = { from: "foo", to: "bar", guard: "g" };
    const st = new Transition(event, opts);

    const obj: any = { from: opts.from, to: opts.to };

    expect(st.equals(obj)).toBe(true);
  });

  it("should fail equality check if from are not the same", () => {
    const opts = { from: "foo", to: "bar", guard: "g" };
    const st = new Transition(event, opts);

    const obj: any = { from: "blah", to: opts.to };

    expect(obj).not.toEqualRuby(st);
  });

  it("should fail equality check if to are not the same", () => {
    const opts = { from: "foo", to: "bar", guard: "g" };
    const st = new Transition(event, opts);

    const obj: any = { from: opts.from, to: "blah" };

    expect(obj).not.toEqualRuby(st);
  });
});

describe("- when performing guard checks", () => {
  useEvent();

  it("should return true of there is no guard", () => {
    const st = new Transition(event, { from: "foo", to: "bar" });

    expect(st.isAllowed(null as any)).toBeTruthy();
  });

  it("should call the method on the object if guard is a symbol", () => {
    const st = new Transition(event, { from: "foo", to: "bar", guard: "test" });

    const obj = double();
    expect(obj).toReceive("test");

    expect(st.isAllowed(obj)).toBe(false);
  });

  it("should add the name of the failed method calls to the failures instance var", async () => {
    const st = new Transition(event, { from: "foo", to: "bar", guard: "test" });

    const obj = double();
    expect(obj).toReceive("test");

    await st.isAllowed(obj);
    expect(st.failures).toEqual(["test"]);
  });

  it("should call the method on the object if unless is a symbol", () => {
    const st = new Transition(event, { from: "foo", to: "bar", unless: "test" });

    const obj = double();
    expect(obj).toReceive("test");

    expect(st.isAllowed(obj)).toBe(true);
  });

  it("should call the method on the object if guard is a string", () => {
    const st = new Transition(event, { from: "foo", to: "bar", guard: "test" });

    const obj = double();
    expect(obj).toReceive("test");

    expect(st.isAllowed(obj)).toBe(false);
  });

  it("should call the method on the object if unless is a string", () => {
    const st = new Transition(event, { from: "foo", to: "bar", unless: "test" });

    const obj = double();
    expect(obj).toReceive("test");

    expect(st.isAllowed(obj)).toBe(true);
  });

  it("should call the proc passing the object if the guard is a proc", () => {
    const st = new Transition(event, { from: "foo", to: "bar", guard: (r: any) => r.test() });

    const obj = double();
    expect(obj).toReceive("test");

    expect(st.isAllowed(obj)).toBe(false);
  });
});

describe("- when executing the transition with a Proc", () => {
  useEvent();

  it("should call a Proc on the object with args", () => {
    const st = new Transition(event, {
      from: "foo",
      to: "bar",
      after: (r: any, a: unknown) => r.test(a),
    });
    const args = { arg1: "1", arg2: "2" };
    const obj = double({ aasm: "aasm" });

    expect(obj).toReceive("test", { with: [args] });

    st.execute(obj, args);
  });

  it("should call a Proc on the object without args", () => {
    let prcObject: unknown = null;
    const prc = (record: unknown) => {
      prcObject = record;
    };

    const st = new Transition(event, { from: "foo", to: "bar", after: prc });
    const args = { arg1: "1", arg2: "2" };
    const obj = double({ aasm: "aasm" });

    st.execute(obj, args);
    expect(prcObject).toBe(obj);
  });
});

describe("- when executing the transition with an :after method call", () => {
  useEvent();

  const args = { arg1: "1", arg2: "2" };

  it("should accept a String for the method name", () => {
    const st = new Transition(event, { from: "foo", to: "bar", after: "test" });
    const obj = double({ aasm: "aasm" });

    expect(obj).toReceive("test");

    st.execute(obj, args);
  });

  it("should accept a Symbol for the method name", () => {
    const st = new Transition(event, { from: "foo", to: "bar", after: "test" });
    const obj = double({ aasm: "aasm" });

    expect(obj).toReceive("test");

    st.execute(obj, args);
  });

  it("should pass args if the target method accepts them", () => {
    const st = new Transition(event, { from: "foo", to: "bar", after: "test" });
    const obj = double({ aasm: "aasm" });

    obj.test = (args: any) => `arg1: ${args.arg1} arg2: ${args.arg2}`;

    const returnValue = st.execute(obj, args);

    expect(returnValue).toBe("arg1: 1 arg2: 2");
  });

  it("should NOT pass args if the target method does NOT accept them", () => {
    const st = new Transition(event, { from: "foo", to: "bar", after: "test" });
    const obj = double({ aasm: "aasm" });

    obj.test = () => "success";

    const returnValue = st.execute(obj, args);

    expect(returnValue).toBe("success");
  });

  it("should allow accessing the from_state and the to_state", () => {
    const transition = new Transition(event, { from: "foo", to: "bar", after: "test" });
    const obj = double({ aasm: new InstanceBase({} as any) });

    obj.test = (_args: any) => `from: ${obj.aasm().fromState} to: ${obj.aasm().toState}`;

    const returnValue = transition.execute(obj, args);

    expect(returnValue).toBe("from: foo to: bar");
  });
});

describe("- when executing the transition with a Class", () => {
  useEvent();

  class AfterTransitionClass {
    record: any;

    constructor(record: any) {
      this.record = record;
    }

    call() {
      return `from: ${this.record.aasm().fromState} to: ${this.record.aasm().toState}`;
    }
  }

  class AfterTransitionClassWithArgs {
    record: any;
    args: any;

    constructor(record: any, args: any) {
      this.record = record;
      this.args = args;
    }

    call() {
      return `arg1: ${this.args.arg1}, arg2: ${this.args.arg2}`;
    }
  }

  class AfterTransitionClassWithoutArgs {
    call() {
      return "success";
    }
  }

  it("passes the record to the initialize method on the class to give access to the from_state and to_state", () => {
    const transition = new Transition(event, {
      from: "foo",
      to: "bar",
      after: AfterTransitionClass,
    });
    const obj = double({ aasm: new InstanceBase({} as any) });

    const returnValue = transition.execute(obj);

    expect(returnValue).toBe("from: foo to: bar");
  });

  it("should pass args to the initialize method on the class if it accepts them", () => {
    const st = new Transition(event, {
      from: "foo",
      to: "bar",
      after: AfterTransitionClassWithArgs,
    });
    const args = { arg1: "1", arg2: "2" };
    const obj = double({ aasm: "aasm" });

    const returnValue = st.execute(obj, args);

    expect(returnValue).toBe("arg1: 1, arg2: 2");
  });

  it("should NOT pass args if the call method of the class if it does NOT accept them", () => {
    const st = new Transition(event, {
      from: "foo",
      to: "bar",
      after: AfterTransitionClassWithoutArgs,
    });
    const obj = double({ aasm: "aasm" });

    const returnValue = st.execute(obj);

    expect(returnValue).toBe("success");
  });
});

describe("- when invoking the transition :success method call", () => {
  useEvent();

  const args = { arg1: "1", arg2: "2" };

  it("should accept a String for the method name", () => {
    const st = new Transition(event, { from: "foo", to: "bar", success: "test" });
    const obj = double({ aasm: "aasm" });

    expect(obj).toReceive("test");

    st.invokeSuccessCallbacks(obj, args);
  });

  it("should accept a Symbol for the method name", () => {
    const st = new Transition(event, { from: "foo", to: "bar", success: "test" });
    const obj = double({ aasm: "aasm" });

    expect(obj).toReceive("test");

    st.invokeSuccessCallbacks(obj, args);
  });

  it("should accept a Array for the method name", () => {
    const st = new Transition(event, { from: "foo", to: "bar", success: ["test1", "test2"] });
    const obj = double({ aasm: "aasm" });

    expect(obj).toReceive("test1");
    expect(obj).toReceive("test2");

    st.invokeSuccessCallbacks(obj, args);
  });

  it("should pass args if the target method accepts them", () => {
    const st = new Transition(event, { from: "foo", to: "bar", success: "test" });
    const obj = double({ aasm: "aasm" });

    obj.test = (args: any) => `arg1: ${args.arg1} arg2: ${args.arg2}`;

    const returnValue = st.invokeSuccessCallbacks(obj, args);

    expect(returnValue).toBe("arg1: 1 arg2: 2");
  });

  it("should NOT pass args if the target method does NOT accept them", () => {
    const st = new Transition(event, { from: "foo", to: "bar", success: "test" });
    const obj = double({ aasm: "aasm" });

    obj.test = () => "success";

    const returnValue = st.invokeSuccessCallbacks(obj, args);

    expect(returnValue).toBe("success");
  });
});
