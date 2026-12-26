import { beforeEach, describe, expect, it } from "vitest";
import { Rollback } from "@blazetrails/activerecord";
import { ActiveSupport } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { Machine } from "@blazetrails/state-machines";
import { Transition } from "@blazetrails/state-machines/transition";
import { Callback } from "@blazetrails/state-machines/callback";
import { assertRaises } from "./support/assertions.js";
import { attrAccessor, isTransactionOpen, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithAfterCommitTransitionCallbacksTest", () => {
  let model: any;
  let machine: any;

  beforeEach(async () => {
    model = await newModel((klass: any) => {
      attrAccessor(klass, "callbackLog");
      klass.prototype.positionalMethod = function (this: any, transition: any) {
        return this.logCallback("positional", transition);
      };
      klass.prototype.doMethod = function (this: any, transition: any) {
        return this.logCallback("do", transition);
      };
      klass.prototype.logCallback = function (this: any, name: any, transition: any) {
        return (this.callbackLog ??= []).push([name, transition.event]);
      };
    });
    machine = new Machine(model, { initial: "parked" });
    machine.otherStates("idling");
    machine.event("ignite", (event: any) => {
      event.transition({ parked: "idling" });
    });
  });

  it("should run callback after commit", async () => {
    const order: any = [];
    machine.afterTransition(() => {
      order.push("after_transition");
    });
    machine.afterTransition({ afterCommit: true }, () => order.push("deferred"));
    model.afterCommit(() => order.push("model_after_commit"));
    const record: any = await model.create();
    order.length = 0;
    await record.ignite();
    expect(order).toEqual(["after_transition", "model_after_commit", "deferred"]);
  });

  it("should defer callback until outer transaction commits", async () => {
    let called: any = false;
    machine.afterTransition({ afterCommit: true }, () => {
      called = true;
    });
    const record: any = await model.create();
    called = false;
    await model.transaction(async () => {
      await record.ignite();
      expect(called, "Callback should not run before the outer transaction commits").toBeFalsy();
    });
    expect(called).toBeTruthy();
  });

  it("should discard callback on rollback", async () => {
    let called: any;
    machine.afterTransition({ afterCommit: true }, () => {
      called = true;
    });
    const record: any = await model.create();
    called = false;
    await model.transaction(async () => {
      await record.ignite();
      throw new Rollback();
    });
    expect(called).toBeFalsy();
    expect((await record.reload()).state).toEqual("parked");
  });

  it("should pass record and transition to callback", async () => {
    let callbackArgs: any = null;
    machine.afterTransition({ afterCommit: true }, (...args: any[]) => {
      callbackArgs = args;
    });
    const record: any = await model.create();
    await record.ignite();
    const [object, transition] = callbackArgs;
    expect(object).toEqual(record);
    expect(transition).toBeInstanceOf(Transition);
    expect(transition.event).toEqual("ignite");
    expect(transition.from).toEqual("parked");
    expect(transition.to).toEqual("idling");
  });

  it("should run outside the transaction", async () => {
    let plainInTransaction: any = null;
    let deferredInTransaction: any = null;
    machine.afterTransition(async (object: any) => {
      plainInTransaction = await isTransactionOpen(object.constructor);
    });
    machine.afterTransition({ afterCommit: true }, async (object: any) => {
      deferredInTransaction = await isTransactionOpen(object.constructor);
    });
    const record: any = await model.create();
    await record.ignite();
    expect(
      plainInTransaction,
      "Plain after_transition should run inside the transaction",
    ).toBeTruthy();
    expect(
      deferredInTransaction,
      "Deferred callback should run after the transaction has committed",
    ).toBeFalsy();
  });

  it("should support do option with method symbol", async () => {
    machine.afterTransition({ afterCommit: true, do: "doMethod" });
    const record: any = await model.create();
    await record.ignite();
    expect(record.callbackLog).toEqual([["do", "ignite"]]);
  });

  it("should support positional method symbol", async () => {
    machine.afterTransition("positionalMethod", { afterCommit: true });
    const record: any = await model.create();
    await record.ignite();
    expect(record.callbackLog).toEqual([["positional", "ignite"]]);
  });

  it("should prefer positional methods over do option", async () => {
    machine.afterTransition("positionalMethod", { afterCommit: true, do: "doMethod" });
    const record: any = await model.create();
    await record.ignite();
    expect(record.callbackLog).toEqual([["positional", "ignite"]]);
  });

  it("should bind block to object when requested", async () => {
    let callbackSelf: any = null;
    let callbackArgs: any = null;
    machine.afterTransition(
      { afterCommit: true, bindToObject: true },
      function (this: any, ...args: any[]) {
        // eslint-disable-next-line @typescript-eslint/no-this-alias
        callbackSelf = this;
        callbackArgs = args;
      },
    );
    const record: any = await model.create();
    await record.ignite();
    expect(callbackSelf).toEqual(record);
    expect(callbackArgs.length).toEqual(1);
    expect(callbackArgs[0]).toBeInstanceOf(Transition);
  });

  it("should work with global bind to object default", async () => {
    const original = Callback.bindToObject;
    try {
      Callback.bindToObject = true;
      let callbackSelf: any = null;
      let transitionArg: any = null;
      machine.afterTransition({ afterCommit: true }, function (this: any, transition: any) {
        // eslint-disable-next-line @typescript-eslint/no-this-alias
        callbackSelf = this;
        transitionArg = transition;
      });
      const record: any = await model.create();
      await record.ignite();
      expect(callbackSelf).toEqual(record);
      expect(transitionArg).toBeInstanceOf(Transition);
    } finally {
      Callback.bindToObject = original;
    }
  });

  it("should detect flag in positional options hash", async () => {
    let called: any = false;
    machine.afterTransition({ afterCommit: true }, () => {
      called = true;
    });
    const record: any = await model.create();
    called = false;
    await model.transaction(async () => {
      await record.ignite();
      expect(called).toBeFalsy();
    });
    expect(called).toBeTruthy();
  });

  it("should respect branch requirements", async () => {
    const fired: any = [];
    machine.state("stalled");
    machine.event("crash", (event: any) => {
      event.transition({ idling: "stalled" });
    });
    machine.afterTransition({ on: "ignite", afterCommit: true }, () =>
      fired.push("ignite_callback"),
    );
    machine.afterTransition({ on: "crash", afterCommit: true }, () => fired.push("crash_callback"));
    const record: any = await model.create();
    await record.ignite();
    expect(fired).toEqual(["ignite_callback"]);
    await record.crash();
    expect(fired).toEqual(["ignite_callback", "crash_callback"]);
  });

  it("should run immediately when no transaction is open", async () => {
    const model: any = await newModel();
    const machine: any = new Machine(model, { initial: "parked", action: null });
    machine.otherStates("idling");
    machine.event("ignite", (event: any) => {
      event.transition({ parked: "idling" });
    });
    let calledDuringEvent: any = false;
    machine.afterTransition({ afterCommit: true }, async (object: any) => {
      calledDuringEvent = true;
      expect(await isTransactionOpen(object.constructor)).toBeFalsy();
    });
    const record: any = await model.create();
    await record.ignite();
    expect(calledDuringEvent).toBeTruthy();
  });

  it("should not affect transition result", async () => {
    machine.afterTransition({ afterCommit: true }, () => kernelThrow(":halt"));
    const record: any = await model.create();
    expect(await record.ignite()).toBeTruthy();
    expect(record.state).toEqual("idling");
  });

  it("should report exception and preserve committed state", async () => {
    const subscriber: any = {
      errors: [],
      report(error: any) {
        this.errors.push(error);
      },
    };
    try {
      ActiveSupport.errorReporter.subscribe(subscriber);
      machine.afterTransition({ afterCommit: true }, () => {
        throw new RuntimeError("boom");
      });
      const record: any = await model.create();
      expect(
        await record.ignite(),
        "Event should succeed despite the deferred callback raising",
      ).toBeTruthy();
      expect(record.state, "In-memory state must not be rolled back").toEqual("idling");
      expect((await record.reload()).state).toEqual("idling");
      expect(subscriber.errors.map((x: any) => x.message)).toEqual(["boom"]);
    } finally {
      ActiveSupport.errorReporter.unsubscribe(subscriber);
    }
  });

  it("should not mutate do option array", async () => {
    const doMethods: any = ["doMethod"];
    machine.afterTransition({ afterCommit: true, do: doMethods });
    const record: any = await model.create();
    await record.ignite();
    expect(record.callbackLog).toEqual([["do", "ignite"]]);
    expect(doMethods).toEqual(["doMethod"]);
  });

  it("should match model after commit semantics under non joinable wrapper", async () => {
    const fired: any = [];
    model.afterCommit(() => fired.push("model"));
    machine.afterTransition({ afterCommit: true }, () => fired.push("deferred"));
    const record: any = await model.create();
    fired.length = 0;
    await model.transaction(
      async () => {
        await record.ignite();
        throw new Rollback();
      },
      { joinable: false },
    );
    expect(fired).toEqual(["model", "deferred"]);
  });

  it("should keep state named after commit as branch requirement", async () => {
    const fired: any = [];
    machine.state("after_commit", "done");
    machine.event("finish", (event: any) => {
      event.transition({ after_commit: "done" });
    });
    machine.afterTransition({ after_commit: "done" }, () => fired.push("scoped"));
    const record: any = await model.create();
    await record.ignite();
    expect(fired).toHaveLength(0);
    await record.updateColumn("state", "after_commit");
    await record.finish();
    expect(fired).toEqual(["scoped"]);
  });

  it("should treat false flag as regular callback", async () => {
    let inTransaction: any = null;
    machine.afterTransition({ afterCommit: false }, async (object: any) => {
      inTransaction = await isTransactionOpen(object.constructor);
    });
    const record: any = await model.create();
    await record.ignite();
    expect(
      inTransaction,
      "after_commit: false should behave as a plain after_transition",
    ).toBeTruthy();
  });

  it("should raise without methods", async () => {
    await assertRaises(ArgumentError, () => machine.afterTransition({ afterCommit: true }));
  });

  it("should not alter plain after transition", async () => {
    let called: any = false;
    machine.afterTransition(() => {
      called = true;
    });
    const record: any = await model.create();
    called = false;
    await model.transaction(async () => {
      await record.ignite();
      expect(called, "Plain after_transition should still run inside the transaction").toBeTruthy();
    });
  });
});
