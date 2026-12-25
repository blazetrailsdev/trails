import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("TransitionBeforeChainSnapshotTest", () => {
  let log: any;
  let klass: any;
  let machine: any;

  beforeEach(() => {
    let localLog: any, localMachine: any;
    log = localLog = [];
    klass = newClass();
    machine = localMachine = new Machine(klass, { initial: "parked" }, (machine: any) => {
      machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
      machine.event("park", (event: any) => event.transition({ idling: "parked" }));
    });
    let registered: any = false;
    machine.beforeTransition(() => {
      localLog.push("first");
      if (!registered) {
        registered = true;
        return localMachine.beforeTransition(() => localLog.push("late"));
      }
    });
  });

  it("should not run a callback registered during the chain", async () => {
    await new klass().ignite();
    expect(log).toEqual(["first"]);
  });

  it("should run it from the next transition", async () => {
    const object: any = new klass();
    await object.ignite();
    await object.park();
    expect(log).toEqual(["first", "first", "late"]);
  });
});
