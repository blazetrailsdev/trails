import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";
import { rbObjId } from "@blazetrails/ruby-compat/object";
import { Fiber } from "@blazetrails/ruby-compat/fiber";

describe("TransitionThreadCurrentPreservationTest", () => {
  let klass: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      declare state: any;
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine("state", { initial: "waiting" }, (machine: any) =>
          machine.event("proceed", (event: any) => event.transition({ waiting: "processing" })),
        );
      }
      constructor() {
        this.state = "waiting";
      }
    };
  });

  it("should preserve thread current object identity across callbacks", async () => {
    const objectIds: any = [];
    Fiber.set("test_store", { value: "test" });
    const originalObjectId: any = rbObjId(Fiber.get<any>("test_store"));
    klass
      .stateMachine()
      .beforeTransition((_obj: any, _transition: any) =>
        objectIds.push(rbObjId(Fiber.get<any>("test_store"))),
      );
    klass.stateMachine().aroundTransition(async (obj: any, transition: any, block: any) => {
      objectIds.push(rbObjId(Fiber.get<any>("test_store")));
      await block();
      return objectIds.push(rbObjId(Fiber.get<any>("test_store")));
    });
    klass
      .stateMachine()
      .afterTransition((_obj: any, _transition: any) =>
        objectIds.push(rbObjId(Fiber.get<any>("test_store"))),
      );
    const object: any = new klass();
    await object.proceed();
    expect(
      objectIds,
      "Thread.current[:test_store] object_id should be preserved across all callbacks",
    ).toEqual(Array(4).fill(originalObjectId));
    expect(Fiber.get<any>("test_store").value).toEqual("test");
    expect(rbObjId(Fiber.get<any>("test_store"))).toEqualRuby(originalObjectId);
  });

  it("should preserve multiple thread locals", async () => {
    Fiber.set("store1", { name: "store1" });
    Fiber.set("store2", { name: "store2" });
    const originalIds: any = {
      store1: rbObjId(Fiber.get<any>("store1")),
      store2: rbObjId(Fiber.get<any>("store2")),
    };
    const collectedIds: any = { store1: [], store2: [] };
    klass.stateMachine().beforeTransition((_obj: any, _transition: any) => {
      collectedIds.store1.push(rbObjId(Fiber.get<any>("store1")));
      return collectedIds.store2.push(rbObjId(Fiber.get<any>("store2")));
    });
    klass.stateMachine().afterTransition((_obj: any, _transition: any) => {
      collectedIds.store1.push(rbObjId(Fiber.get<any>("store1")));
      return collectedIds.store2.push(rbObjId(Fiber.get<any>("store2")));
    });
    const object: any = new klass();
    await object.proceed();
    expect(collectedIds.store1).toEqual(Array(2).fill(originalIds.store1));
    expect(collectedIds.store2).toEqual(Array(2).fill(originalIds.store2));
  });

  it("should handle nil thread locals gracefully", async () => {
    Fiber.set("nil_store", null);
    klass
      .stateMachine()
      .beforeTransition((_obj: any, _transition: any) => Fiber.get<any>("nil_store"));
    const object: any = new klass();
    await object.proceed();
    expect(true).toBeTruthy();
  });

  it("should allow thread local modification in fiber", async () => {
    Fiber.set("modifiable", { count: 0 });
    const originalObjectId: any = rbObjId(Fiber.get<any>("modifiable"));
    klass
      .stateMachine()
      .beforeTransition(
        (_obj: any, _transition: any) => (Fiber.get<any>("modifiable")["count"] += 1),
      );
    klass.stateMachine().aroundTransition(async (obj: any, transition: any, block: any) => {
      Fiber.get<any>("modifiable")["count"] += 10;
      await block();
      return (Fiber.get<any>("modifiable")["count"] += 100);
    });
    klass
      .stateMachine()
      .afterTransition(
        (_obj: any, _transition: any) => (Fiber.get<any>("modifiable")["count"] += 1000),
      );
    const object: any = new klass();
    await object.proceed();
    expect(rbObjId(Fiber.get<any>("modifiable"))).toEqualRuby(originalObjectId);
    expect(Fiber.get<any>("modifiable").count).toEqual(1111);
  });
});
