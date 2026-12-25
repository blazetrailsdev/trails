import { afterEach, beforeEach, describe, it } from "vitest";
import "../../test-helper.js";
import { AttributeTransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Transition } from "@blazetrails/state-machines/transition";
import { newClass } from "../../support/new-class.js";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Machine } from "@blazetrails/state-machines/machine";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { rbModRemoveConst } from "@blazetrails/ruby-compat/variable";

describe("AttributeTransitionCollectionMarshallingTest", () => {
  let object: any;
  let machine: any;
  let klass: any;
  function transitions(options: any = {}) {
    return new AttributeTransitionCollection(
      [new Transition(object, machine, "ignite", "parked", "idling")],
      options,
    );
  }

  beforeEach(() => {
    klass = newClass();
    constSet(TopLevel, "Example", klass);
    machine = new Machine(klass, { initial: "parked", action: "save" });
    machine.state("idling");
    machine.event("ignite");
    object = new klass();
    object.stateEvent = "ignite";
  });

  afterEach(() => {
    rbModRemoveConst(TopLevel, "Example");
  });

  it("should marshal during before callbacks", async () => {
    machine.beforeTransition((object: any, _transition: any) => Marshal.dump(object));
    await transitions({ after: false }).perform(() => true);
    await transitions().perform(() => true);
  });

  it("should marshal during action", async () => {
    await transitions({ after: false }).perform(() => {
      Marshal.dump(object);
      return true;
    });
    await transitions().perform(() => {
      Marshal.dump(object);
      return true;
    });
  });

  it("should marshal during after callbacks", async () => {
    machine.afterTransition((object: any, _transition: any) => Marshal.dump(object));
    await transitions({ after: false }).perform(() => true);
    await transitions().perform(() => true);
  });

  it("should marshal during around callbacks before yield", async () => {
    machine.aroundTransition(async (object: any, _transition: any, block: any) => {
      Marshal.dump(object);
      return await block();
    });
    await transitions({ after: false }).perform(() => true);
    await transitions().perform(() => true);
  });

  it("should marshal during around callbacks after yield", async () => {
    machine.aroundTransition(async (object: any, _transition: any, block: any) => {
      await block();
      return Marshal.dump(object);
    });
    await transitions({ after: false }).perform(() => true);
    await transitions().perform(() => true);
  });
});
