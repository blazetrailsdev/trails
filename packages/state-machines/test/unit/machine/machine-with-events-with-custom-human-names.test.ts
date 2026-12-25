import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineWithEventsWithCustomHumanNamesTest", () => {
  let klass: any;
  let machine: any;
  let event: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    event = machine.event("ignite", { humanName: "start" });
  });

  it("should use custom human name", () => {
    expect(event.humanName()).toEqual("start");
  });

  it("should allow human state name lookup", () => {
    expect(klass.humanStateEventName("ignite")).toEqual("start");
  });
});
