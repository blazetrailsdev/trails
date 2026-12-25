import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { rbObjMethod } from "@blazetrails/ruby-compat/method";

describe("EventWithGuardArgumentsTest", () => {
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      trialEnabled: any = null;
      force: any = null;
      constructor() {
        this.trialEnabled = true;
        this.force = false;
        this.initializeStateMachines?.();
      }
      isTrialEnabled() {
        return this.trialEnabled;
      }
      isForced() {
        return this.force;
      }
    };
    machine = new Machine(klass, { initial: "uninitialized" });
    machine.otherStates("trial", "active", "future_active");
    object = new klass();
  });

  it("backward compatibility with single parameter guards", async () => {
    machine.event("start", (event: any) => {
      event.transition({ uninitialized: "trial" }, { if: (obj: any) => obj.isTrialEnabled() });
      event.transition({ uninitialized: "active" });
    });
    object.trialEnabled = true;
    expect(await object.start("skip_trial")).toBeTruthy();
    expect(object.state).toEqual("trial");
  });

  it("backward compatibility with symbol guards", async () => {
    machine.event("start", (event: any) => {
      event.transition({ uninitialized: "trial" }, { if: "isTrialEnabled" });
      event.transition({ uninitialized: "active" });
    });
    object.trialEnabled = true;
    expect(await object.start("any_args", "should_be", "ignored")).toBeTruthy();
    expect(object.state).toEqual("trial");
  });

  it("new guard with event arguments splat parameters", async () => {
    machine.event("start", (event: any) => {
      event.transition(
        { uninitialized: "trial" },
        { if: (obj: any, ...args: any[]) => obj.isTrialEnabled() && !args.includes("skip_trial") },
      );
      event.transition({ uninitialized: "active" });
    });
    object.trialEnabled = true;
    object.state = "uninitialized";
    expect(await object.start()).toBeTruthy();
    expect(object.state).toEqual("trial");
    object.state = "uninitialized";
    expect(await object.start("skip_trial")).toBeTruthy();
    expect(object.state).toEqual("active");
  });

  it("new guard with event arguments explicit parameters", async () => {
    machine.event("start", (event: any) => {
      event.transition(
        { uninitialized: "future_active" },
        { if: (_obj: any, skipTrial: any, futureDate: any) => skipTrial && futureDate },
      );
      event.transition(
        { uninitialized: "trial" },
        { if: (obj: any, skipTrial: any) => obj.isTrialEnabled() && !skipTrial },
      );
      event.transition({ uninitialized: "active" });
    });
    object.state = "uninitialized";
    expect(await object.start(true, true)).toBeTruthy();
    expect(object.state).toEqual("future_active");
    object.state = "uninitialized";
    expect(await object.start(false, false)).toBeTruthy();
    expect(object.state).toEqual("trial");
    object.state = "uninitialized";
    expect(await object.start(true, false)).toBeTruthy();
    expect(object.state).toEqual("active");
  });

  it("unless guards with event arguments", async () => {
    machine.event("start", (event: any) => {
      event.transition(
        { uninitialized: "trial" },
        { unless: (_obj: any, ...args: any[]) => args.includes("skip_trial") },
      );
      event.transition({ uninitialized: "active" });
    });
    object.state = "uninitialized";
    expect(await object.start()).toBeTruthy();
    expect(object.state).toEqual("trial");
    object.state = "uninitialized";
    expect(await object.start("skip_trial")).toBeTruthy();
    expect(object.state).toEqual("active");
  });

  it("mixed guard types with event arguments", async () => {
    machine.event("start", (event: any) => {
      event.transition(
        { uninitialized: "future_active" },
        { if: (_obj: any, ...args: any[]) => args.includes("future") },
      );
      event.transition({ uninitialized: "trial" }, { if: (obj: any) => obj.isTrialEnabled() });
      event.transition({ uninitialized: "active" });
    });
    object.state = "uninitialized";
    expect(await object.start("future")).toBeTruthy();
    expect(object.state).toEqual("future_active");
    object.state = "uninitialized";
    object.trialEnabled = true;
    expect(await object.start()).toBeTruthy();
    expect(object.state).toEqual("trial");
    object.state = "uninitialized";
    object.trialEnabled = false;
    expect(await object.start()).toBeTruthy();
    expect(object.state).toEqual("active");
  });

  it("zero arity guards still work", async () => {
    let called: any = false;
    machine.event("start", (event: any) =>
      event.transition(
        { uninitialized: "active" },
        {
          if: () => {
            called = true;
            return true;
          },
        },
      ),
    );
    object.state = "uninitialized";
    expect(await object.start("any", "args")).toBeTruthy();
    expect(object.state).toEqual("active");
    expect(called, "Zero-arity guard should have been called").toBeTruthy();
  });

  it("complex use case from github issue", async () => {
    machine.event("start", (event: any) => {
      event.transition(
        { uninitialized: "trial" },
        {
          if: (subscription: any, ...args: any[]) =>
            subscription.isTrialEnabled() && (args.length === 0 || args[0] !== true),
        },
      );
      event.transition({ from: ["uninitialized", "trial"], to: "active" });
    });
    object.trialEnabled = true;
    object.state = "uninitialized";
    expect(await object.start()).toBeTruthy();
    expect(object.state).toEqual("trial");
    object.state = "uninitialized";
    expect(await object.start(true)).toBeTruthy();
    expect(object.state).toEqual("active");
  });

  it("method guards with arguments unsupported", async () => {
    const testMethod: any = rbObjMethod(object, "isTrialEnabled");
    machine.event("start", (event: any) => {
      event.transition({ uninitialized: "trial" }, { if: testMethod });
      event.transition({ uninitialized: "active" });
    });
    object.trialEnabled = true;
    object.state = "uninitialized";
    expect(await object.start("any_args")).toBeTruthy();
    expect(object.state).toEqual("trial");
  });

  // PERMANENT-SKIP: packages/state-machines/CLAUDE.md, "Ruby-source strings are not evaluated"
  it.skip("string guards with arguments unsupported", () => {});
});
