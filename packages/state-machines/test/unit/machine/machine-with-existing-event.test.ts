import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";

describe("MachineWithExistingEventTest", () => {
  let machine: any;
  let event: any;
  let sameEvent: any;

  beforeEach(() => {
    machine = new Machine(newClass());
    event = machine.event("ignite");
    sameEvent = machine.event("ignite");
  });

  it("should not create new event", () => {
    expect(sameEvent).toBe(event);
  });

  it("should allow accessing event without block", () => {
    expect(machine.event("ignite")).toEqualRuby(event);
  });
});
