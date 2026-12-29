/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it } from "vitest";
import { Foo } from "../models/foo.js";
import { ParametrisedEventMultiple } from "../models/parametrised-event-multiple.js";
import "../support/receive.js";
import "../test-helper.js";

describe("current event", () => {
  let pe: any;
  beforeEach(() => {
    pe = new ParametrisedEventMultiple();
  });

  it("if no event has been triggered", async () => {
    expect(pe.aasm("left").currentEvent).toBeNull();
  });

  it("if a event has been triggered", async () => {
    await pe.wakeup();
    expect(pe.aasm("left").currentEvent).toBe("wakeup");
  });

  it("if no event has been triggered", async () => {
    await pe.wakeupBang();
    expect(pe.aasm("left").currentEvent).toBe("wakeup!");
  });
});

describe("parametrised events", () => {
  let pe: any;
  beforeEach(() => {
    pe = new ParametrisedEventMultiple();
  });

  it("should transition to specified next state (sleeping to showering)", async () => {
    await pe.wakeupBang("showering");
    expect(pe.aasm("left").currentState).toBe("showering");
  });

  it("should transition to specified next state (sleeping to working)", async () => {
    await pe.wakeupBang("working");
    expect(pe.aasm("left").currentState).toBe("working");
  });

  it("should transition to default (first or showering) state", async () => {
    await pe.wakeupBang();
    expect(pe.aasm("left").currentState).toBe("showering");
  });

  it("should transition to default state when :after transition invoked", async () => {
    await pe.dressBang("purple", "dressy");
    expect(pe.aasm("left").currentState).toBe("working");
  });

  it("should call :after transition method with args", async () => {
    await pe.wakeupBang("showering");
    expect(pe).toReceive("wearClothes", { with: ["blue", "jeans"] });
    await pe.dressBang("working", "blue", "jeans");
  });

  it("should call :after transition proc", async () => {
    await pe.wakeupBang("showering");
    expect(pe).toReceive("wearClothes", { with: ["purple", "slacks"] });
    await pe.dressBang("dating", "purple", "slacks");
  });

  it("should call :after transition with an array of methods", async () => {
    await pe.wakeupBang("showering");
    expect(pe).toReceive("conditionHair");
    expect(pe).toReceive("fixHair");
    await pe.dressBang("prettying_up");
  });
});

describe("event firing without persistence", () => {
  it("should attempt to persist if aasm_write_state is defined", async () => {
    const foo: any = new Foo();
    foo.aasmWriteState = () => null;
    expect(foo.isOpen()).toBeTruthy();

    expect(foo).toReceive("aasmWriteStateWithoutPersistence");
    await foo.close();
  });
});
