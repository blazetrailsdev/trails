import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { raise } from "../../support/assertions.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";

describe("TransitionPersistedTest", () => {
  let memo: any;
  let machine: any;
  let object: any;
  let klass: any;
  async function transition() {
    return (memo ??= await machine.events.get("ignite").transitionFor(object));
  }

  beforeEach(() => {
    memo = null;
    klass = class {
      [key: string]: any;
      saveResult: any = null;
      saveError: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
      save() {
        if (this.saveError) {
          raise(new this.saveError());
        }
        return this.saveResult;
      }
    };
    machine = new Machine(klass, { action: "save", initial: "parked" });
    machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
    object = new klass();
    object.saveResult = true;
  });

  it("should not be persisted when new", async () => {
    expect((await transition()).isPersisted()).toBeFalsy();
  });

  it("should be persisted after persist", async () => {
    (await transition()).persist();
    expect((await transition()).isPersisted()).toBeTruthy();
  });

  it("should not be persisted after rollback", async () => {
    (await transition()).persist();
    (await transition()).rollback();
    expect((await transition()).isPersisted()).toBeFalsy();
  });

  it("should not be persisted after reset", async () => {
    (await transition()).persist();
    await (await transition()).reset();
    expect((await transition()).isPersisted()).toBeFalsy();
  });

  it("should be persisted after a successful perform", async () => {
    expect(await (await transition()).perform()).toBeTruthy();
    expect((await transition()).isPersisted()).toBeTruthy();
  });

  it("should be persisted after a perform without the action", async () => {
    expect(await (await transition()).perform(false)).toBeTruthy();
    expect((await transition()).isPersisted()).toBeTruthy();
  });

  it("should not be persisted when a before callback halts", async () => {
    machine.beforeTransition(() => {
      kernelThrow(":halt");
    });
    expect(await (await transition()).perform()).toBeFalsy();
    expect((await transition()).isPersisted()).toBeFalsy();
  });

  it("should not be persisted when the action fails", async () => {
    object.saveResult = false;
    expect(await (await transition()).perform()).toBeFalsy();
    expect((await transition()).isPersisted()).toBeFalsy();
    expect(object.state).toEqual("parked");
  });

  it("should not be persisted when the action raises", async () => {
    object.saveError = ArgumentError;
    await expect(
      (async () => {
        await (await transition()).perform();
      })(),
    ).rejects.toThrow(ArgumentError);
    expect((await transition()).isPersisted()).toBeFalsy();
  });

  it("should stay persisted when an after callback halts", async () => {
    machine.afterTransition(() => {
      kernelThrow(":halt");
    });
    expect(await (await transition()).perform()).toBeTruthy();
    expect((await transition()).isPersisted()).toBeTruthy();
  });

  it("should stay persisted when an around callback halts after yielding", async () => {
    machine.aroundTransition(async (_object: any, _transition: any, block: any) => {
      await block();
      kernelThrow(":halt");
    });
    expect(await (await transition()).perform()).toBeTruthy();
    expect((await transition()).isPersisted()).toBeTruthy();
  });

  it("should stay persisted when an around callback raises after yielding", async () => {
    machine.aroundTransition(async (_object: any, _transition: any, block: any) => {
      await block();
      return raise(new ArgumentError());
    });
    await expect(
      (async () => {
        await (await transition()).perform(false);
      })(),
    ).rejects.toThrow(ArgumentError);
    expect((await transition()).isPersisted()).toBeTruthy();
    expect(object.state).toEqual("idling");
  });

  it("should be persisted after a successful preview", async () => {
    expect(
      await new TransitionCollection([await transition()], { after: false }).perform(),
    ).toBeTruthy();
    expect((await transition()).isPreviewed()).toBeTruthy();
    expect((await transition()).isPersisted()).toBeTruthy();
  });

  it("should not be persisted after a failed preview", async () => {
    object.saveResult = false;
    expect(
      await new TransitionCollection([await transition()], { after: false }).perform(),
    ).toBeFalsy();
    expect((await transition()).isPersisted()).toBeFalsy();
  });
});
