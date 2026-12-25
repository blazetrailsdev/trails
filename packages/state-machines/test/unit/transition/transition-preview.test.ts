import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { assertRaises, raise } from "../../support/assertions.js";
import { Fiber } from "@blazetrails/ruby-compat/fiber";

class Fatal extends Error {}

function transitionPreviewBehavior(
  previewWith: (transition: any) => unknown,
): () => { log: any; transition: any } {
  let log: any;
  let klass: any;
  let machine: any;
  let transition: any;

  async function runTransition(block: any) {
    await previewWith(transition);
    return await transition.runCallbacks(block);
  }

  beforeEach(async () => {
    log = [];
    klass = newClass();
    machine = new Machine(klass, { initial: "parked" }, (machine: any) => {
      machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
      machine.beforeTransition(() => log.push("before"));
      machine.aroundTransition(async (_object: any, _transition: any, block: any) => {
        const previous = Fiber.get("sm_tenant");
        try {
          Fiber.set("sm_tenant", "tenant");
          log.push("around_in");
          await block();
          log.push(["around_out", Fiber.get("sm_tenant")]);
        } finally {
          Fiber.set("sm_tenant", previous);
          log.push("around_ensure");
        }
      });
      machine.afterTransition(() => log.push("after"));
      machine.afterFailure(() => log.push("failure"));
    });
    transition = await machine.events.get("ignite").transitionFor(new klass());
  });

  afterEach(() => {
    Fiber.set("sm_tenant", null);
  });

  it("should run the action once inside the around", async () => {
    await runTransition(() => {
      log.push(["action", Fiber.get("sm_tenant")]);
      return { success: true };
    });
    expect(log).toEqual([
      "before",
      "around_in",
      ["action", "tenant"],
      ["around_out", "tenant"],
      "around_ensure",
      "after",
    ]);
  });

  it("should let the around see context the action deleted", async () => {
    await runTransition(() => {
      Fiber.set("sm_tenant", null);
      return { success: true };
    });
    expect(log).toContainEqual(["around_out", null]);
  });

  it("should leave the callers context as the around restored it", async () => {
    Fiber.set("sm_tenant", "original");
    await runTransition(() => ({ success: true }));
    expect(Fiber.get("sm_tenant")).toEqual("original");
  });

  it("should not run afters when the action fails", async () => {
    await runTransition(() => ({ success: false }));
    expect(log).toEqual(["before", "around_in", "around_ensure", "failure"]);
  });

  it("should unwind the around when the action raises", async () => {
    await assertRaises(RuntimeError, () => runTransition(() => raise(new RuntimeError("boom"))));
    expect(log).toEqual(["before", "around_in", "around_ensure"]);
  });

  it("should unwind the around for any exception", async () => {
    await assertRaises(Fatal, () => runTransition(() => raise(new Fatal())));
    expect(log).toEqual(["before", "around_in", "around_ensure"]);
  });

  return () => ({ log, transition });
}

describe("TransitionPreviewedThenRunTest", () => {
  const preview = (transition: any) =>
    transition.runCallbacks({ after: false }, () => ({ success: true }));
  const current = transitionPreviewBehavior(preview);

  it("should only run befores before the first around", async () => {
    const { log, transition } = current();
    await preview(transition);
    expect(log).toEqual(["before"]);
  });

  it("should run failure callbacks when the preview fails", async () => {
    const { log, transition } = current();
    await transition.runCallbacks({ after: false }, () => ({ success: false }));
    expect(log).toEqual(["before", "failure"]);
  });

  it("should leave nothing entered without the full run", async () => {
    const { log, transition } = current();
    await preview(transition);
    expect(log).not.toContain("around_in");
    expect(transition.isPreviewed()).toBeTruthy();
  });
});

describe("TransitionRunWithoutPreviewTest", () => {
  transitionPreviewBehavior(() => {});
});

describe("TransitionPreviewOrderTest", () => {
  let log: any;
  let calls: any;
  let machine: any;
  let transition: any;
  function action() {
    log.push("action");
    return { success: true };
  }

  beforeEach(async () => {
    let localLog: any, localCalls: any;
    log = localLog = [];
    calls = localCalls = { first: 0, around: 0 };
    const klass: any = newClass();
    machine = new Machine(klass, { initial: "parked" }, (machine: any) => {
      machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
      machine.beforeTransition({ if: (_0: any) => (localCalls["first"] += 1) }, () =>
        localLog.push("first_before"),
      );
      machine.aroundTransition(
        { if: (_0: any) => (localCalls["around"] += 1) === 2 },
        async (_object: any, _transition: any, block: any) => {
          localLog.push("around_in");
          await block();
          return localLog.push("around_out");
        },
      );
      machine.beforeTransition(() => localLog.push("second_before"));
    });
    transition = await machine.events.get("ignite").transitionFor(new klass());
  });

  it("should interleave as declared without a preview", async () => {
    calls.around = 1;
    await transition.runCallbacks(() => action());
    expect(log).toEqual(["first_before", "around_in", "second_before", "action", "around_out"]);
  });

  it("should run every before in the preview", async () => {
    await transition.runCallbacks({ after: false }, () => action());
    expect(log).toEqual(["first_before", "second_before", "action"]);
  });

  it("should not evaluate around conditions in the preview", async () => {
    await transition.runCallbacks({ after: false }, () => action());
    expect(calls.around).toEqual(0);
  });

  it("should wrap only the action after a preview", async () => {
    calls.around = 1;
    await transition.runCallbacks({ after: false }, () => ({ success: true }));
    log.length = 0;
    await transition.runCallbacks(() => action());
    expect(log).toEqual(["around_in", "action", "around_out"]);
  });

  it("should evaluate each condition once", async () => {
    await transition.runCallbacks(() => action());
    expect(calls).toEqual({ first: 1, around: 1 });
  });

  it("should not run befores without before or after", async () => {
    await transition.runCallbacks({ before: false, after: false }, () => action());
    expect(log).toHaveLength(0);
  });
});

describe("TransitionPreviewValidationAgreementTest", () => {
  let machine: any;
  let object: any;
  let transition: any;

  beforeEach(async () => {
    const klass: any = class {
      [key: string]: any;
      token: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    machine = new Machine(klass, { initial: "parked" }, (machine: any) => {
      machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
      machine.aroundTransition((_object: any, _transition: any, block: any) => block());
      machine.beforeTransition((localObject: any) => (localObject.token = "issued"));
    });
    object = new klass();
    transition = await machine.events.get("ignite").transitionFor(object);
  });

  it("should validate with what every before set", async () => {
    let seen: any = null;
    await transition.runCallbacks({ after: false }, () => {
      seen = object.token;
      return { success: true };
    });
    expect(seen).toEqual("issued");
  });
});
