import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";

describe("TransitionCollectionWithCompletedPreviewTest", () => {
  let transition: any;
  let klass: any;
  let machine: any;
  let object: any;
  async function performTwice() {
    return [
      await new TransitionCollection([transition]).perform(),
      await new TransitionCollection([transition]).perform(),
    ];
  }

  beforeEach(async () => {
    klass = newClass();
    machine = new Machine(klass, { initial: "parked" });
    machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
    object = new klass();
    transition = await machine.events.get("ignite").transitionFor(object);
  });

  it("should perform again without a preview", async () => {
    expect(await performTwice()).toEqual([true, true]);
  });

  it("should perform again after a preview", async () => {
    await new TransitionCollection([transition], { after: false }).perform();
    expect(await performTwice()).toEqual([true, true]);
    expect(transition.isPreviewed()).toBeFalsy();
  });
});

describe("TransitionCollectionWithHaltInLaterMachineTest", () => {
  let log: any;
  let klass: any;
  let transitions: any;

  beforeEach(async () => {
    let localLog: any;
    log = localLog = [];
    klass = newClass();
    const first: any = new Machine(klass, "state", { initial: "parked" });
    first.event("ignite", (event: any) => event.transition({ parked: "idling" }));
    first.beforeTransition(() => localLog.push("first"));
    first.afterFailure(() => localLog.push("first_failure"));
    const second: any = new Machine(klass, "alarm_state", { initial: "off" });
    second.event("arm", (event: any) => event.transition({ off: "on" }));
    second.beforeTransition(() => {
      localLog.push("second");
      kernelThrow(":halt");
    });
    second.afterFailure(() => localLog.push("second_failure"));
    const object: any = new klass();
    transitions = [
      await first.events.get("ignite").transitionFor(object),
      await second.events.get("arm").transitionFor(object),
    ];
  });

  it("should fail every transition in a full run", async () => {
    expect(await new TransitionCollection(transitions).perform()).toBeFalsy();
    expect(log).toEqual(["first", "second", "second_failure", "first_failure"]);
  });

  it("should fail every transition in a preview", async () => {
    expect(await new TransitionCollection(transitions, { after: false }).perform()).toBeFalsy();
    expect(log).toEqual(["first", "second", "second_failure", "first_failure"]);
  });
});
