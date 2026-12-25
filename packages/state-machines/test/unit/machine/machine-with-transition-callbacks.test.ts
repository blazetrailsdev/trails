import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises } from "../../support/assertions.js";

describe("MachineWithTransitionCallbacksTest", () => {
  let klass: any;
  let machine: any;
  let event: any;
  let object: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      callbacks: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    machine = new Machine(klass, { initial: "parked" });
    event = machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
    object = new klass();
    object.callbacks = [];
  });

  it("should not raise exception if implicit option specified", () => {
    machine.beforeTransition({ invalid: "valid", do: () => {} });
  });

  it("should raise exception if method not specified", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      machine.beforeTransition({ to: "idling" });
    });
    expect(exception.message).toEqual("Method(s) for callback must be specified");
  });

  it("should invoke callbacks during transition", async () => {
    machine.beforeTransition((localObject: any) => localObject.callbacks.push("before"));
    machine.afterTransition((localObject: any) => localObject.callbacks.push("after"));
    machine.aroundTransition(async (localObject: any, _transition: any, block: any) => {
      localObject.callbacks.push("before_around");
      await block();
      return localObject.callbacks.push("after_around");
    });
    await event.fire(object);
    expect(object.callbacks).toEqual(["before", "before_around", "after_around", "after"]);
  });

  it("should allow multiple callbacks", async () => {
    machine.beforeTransition(
      (localObject: any) => localObject.callbacks.push("before1"),
      (localObject: any) => localObject.callbacks.push("before2"),
    );
    machine.afterTransition(
      (localObject: any) => localObject.callbacks.push("after1"),
      (localObject: any) => localObject.callbacks.push("after2"),
    );
    machine.aroundTransition(
      async (localObject: any, _transition: any, block: any) => {
        localObject.callbacks.push("before_around1");
        await block();
        return localObject.callbacks.push("after_around1");
      },
      async (localObject: any, _transition: any, block: any) => {
        localObject.callbacks.push("before_around2");
        await block();
        return localObject.callbacks.push("after_around2");
      },
    );
    await event.fire(object);
    expect(object.callbacks).toEqual([
      "before1",
      "before2",
      "before_around1",
      "before_around2",
      "after_around2",
      "after_around1",
      "after1",
      "after2",
    ]);
  });

  it("should allow multiple callbacks with requirements", async () => {
    machine.beforeTransition(
      (localObject: any) => localObject.callbacks.push("before_parked1"),
      (localObject: any) => localObject.callbacks.push("before_parked2"),
      { from: "parked" },
    );
    machine.beforeTransition(
      (localObject: any) => localObject.callbacks.push("before_idling1"),
      (localObject: any) => localObject.callbacks.push("before_idling2"),
      { from: "idling" },
    );
    machine.afterTransition(
      (localObject: any) => localObject.callbacks.push("after_parked1"),
      (localObject: any) => localObject.callbacks.push("after_parked2"),
      { from: "parked" },
    );
    machine.afterTransition(
      (localObject: any) => localObject.callbacks.push("after_idling1"),
      (localObject: any) => localObject.callbacks.push("after_idling2"),
      { from: "idling" },
    );
    machine.aroundTransition(
      async (localObject: any, _transition: any, block: any) => {
        localObject.callbacks.push("before_around_parked1");
        await block();
        return localObject.callbacks.push("after_around_parked1");
      },
      async (localObject: any, _transition: any, block: any) => {
        localObject.callbacks.push("before_around_parked2");
        await block();
        return localObject.callbacks.push("after_around_parked2");
      },
      { from: "parked" },
    );
    machine.aroundTransition(
      async (localObject: any, _transition: any, block: any) => {
        localObject.callbacks.push("before_around_idling1");
        await block();
        return localObject.callbacks.push("after_around_idling1");
      },
      async (localObject: any, _transition: any, block: any) => {
        localObject.callbacks.push("before_around_idling2");
        await block();
        return localObject.callbacks.push("after_around_idling2");
      },
      { from: "idling" },
    );
    await event.fire(object);
    expect(object.callbacks).toEqual([
      "before_parked1",
      "before_parked2",
      "before_around_parked1",
      "before_around_parked2",
      "after_around_parked2",
      "after_around_parked1",
      "after_parked1",
      "after_parked2",
    ]);
  });

  it("should support from requirement", async () => {
    machine.beforeTransition({
      from: "parked",
      do: (localObject: any) => localObject.callbacks.push("parked"),
    });
    machine.beforeTransition({
      from: "idling",
      do: (localObject: any) => localObject.callbacks.push("idling"),
    });
    await event.fire(object);
    expect(object.callbacks).toEqual(["parked"]);
  });

  it("should support except from requirement", async () => {
    machine.beforeTransition({
      exceptFrom: "parked",
      do: (localObject: any) => localObject.callbacks.push("parked"),
    });
    machine.beforeTransition({
      exceptFrom: "idling",
      do: (localObject: any) => localObject.callbacks.push("idling"),
    });
    await event.fire(object);
    expect(object.callbacks).toEqual(["idling"]);
  });

  it("should support to requirement", async () => {
    machine.beforeTransition({
      to: "parked",
      do: (localObject: any) => localObject.callbacks.push("parked"),
    });
    machine.beforeTransition({
      to: "idling",
      do: (localObject: any) => localObject.callbacks.push("idling"),
    });
    await event.fire(object);
    expect(object.callbacks).toEqual(["idling"]);
  });

  it("should support except to requirement", async () => {
    machine.beforeTransition({
      exceptTo: "parked",
      do: (localObject: any) => localObject.callbacks.push("parked"),
    });
    machine.beforeTransition({
      exceptTo: "idling",
      do: (localObject: any) => localObject.callbacks.push("idling"),
    });
    await event.fire(object);
    expect(object.callbacks).toEqual(["parked"]);
  });

  it("should support on requirement", async () => {
    machine.beforeTransition({
      on: "park",
      do: (localObject: any) => localObject.callbacks.push("park"),
    });
    machine.beforeTransition({
      on: "ignite",
      do: (localObject: any) => localObject.callbacks.push("ignite"),
    });
    await event.fire(object);
    expect(object.callbacks).toEqual(["ignite"]);
  });

  it("should support except on requirement", async () => {
    machine.beforeTransition({
      exceptOn: "park",
      do: (localObject: any) => localObject.callbacks.push("park"),
    });
    machine.beforeTransition({
      exceptOn: "ignite",
      do: (localObject: any) => localObject.callbacks.push("ignite"),
    });
    await event.fire(object);
    expect(object.callbacks).toEqual(["park"]);
  });

  it("should support implicit requirement", async () => {
    machine.beforeTransition({
      parked: "idling",
      do: (localObject: any) => localObject.callbacks.push("parked"),
    });
    machine.beforeTransition({
      idling: "parked",
      do: (localObject: any) => localObject.callbacks.push("idling"),
    });
    await event.fire(object);
    expect(object.callbacks).toEqual(["parked"]);
  });

  it("should track states defined in transition callbacks", () => {
    machine.beforeTransition({ parked: "idling", do: () => {} });
    machine.afterTransition({ first_gear: "second_gear", do: () => {} });
    machine.aroundTransition({ third_gear: "fourth_gear", do: () => {} });
    expect(machine.states.map((state: any) => state.name)).toEqual([
      "parked",
      "idling",
      "first_gear",
      "second_gear",
      "third_gear",
      "fourth_gear",
    ]);
  });

  it("should not duplicate states defined in multiple event transitions", () => {
    machine.beforeTransition({ parked: "idling", do: () => {} });
    machine.afterTransition({ first_gear: "second_gear", do: () => {} });
    machine.afterTransition({ parked: "idling", do: () => {} });
    machine.aroundTransition({ parked: "idling", do: () => {} });
    expect(machine.states.map((state: any) => state.name)).toEqual([
      "parked",
      "idling",
      "first_gear",
      "second_gear",
    ]);
  });

  it("should define predicates for each state", () => {
    for (const predicate of ["isParked", "isIdling"]) {
      expect(object).toRespondTo(predicate);
    }
  });
});
