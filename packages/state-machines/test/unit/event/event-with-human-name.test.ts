import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Event } from "@blazetrails/state-machines/event";

describe("EventWithHumanNameTest", () => {
  let klass: any;
  let machine: any;
  let event: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.events.append((event = new Event(machine, "ignite", { humanName: "start" })));
  });

  it("should use custom human name", () => {
    expect(event.humanName()).toEqual("start");
  });
});
