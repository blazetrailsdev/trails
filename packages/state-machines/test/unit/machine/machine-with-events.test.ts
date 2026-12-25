import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Event } from "@blazetrails/state-machines/event";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { IndexError } from "@blazetrails/ruby-compat/index-error";
import { assertRaises } from "../../support/assertions.js";

describe("MachineWithEventsTest", () => {
  let klass: any;
  let machine: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
  });

  it("should return the created event", () => {
    expect(machine.event("ignite")).toBeInstanceOf(Event);
  });

  it("should create event with given name", () => {
    const event: any = machine.event("ignite", () => {});
    expect(event.name).toEqual("ignite");
  });

  it("should evaluate block within event context", () => {
    let responded: any = false;
    machine.event("ignite", (event: any) => (responded = rbObjRespondTo(event, "transition")));
    expect(responded).toBeTruthy();
  });

  it("should be aliased as on", () => {
    const event: any = machine.on("ignite", () => {});
    expect(event.name).toEqual("ignite");
  });

  it("should have events", () => {
    const event: any = machine.event("ignite");
    expect(machine.events.toA()).toEqualRuby([event]);
  });

  it("should allow human state name lookup", () => {
    machine.event("ignite");
    expect(klass.humanStateEventName("ignite")).toEqual("ignite");
  });

  it("should raise exception on invalid human state event name lookup", async () => {
    const exception: any = await assertRaises(IndexError, () => {
      klass.humanStateEventName("invalid");
    });
    expect(exception.message).toEqual(":invalid is an invalid name");
  });

  // PERMANENT-SKIP: a Ruby Symbol and a Ruby String are both a JS string
  it.skip("should raise exception if conflicting type used for name", () => {});
});
