import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Event } from "@blazetrails/state-machines/event";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises } from "../../support/assertions.js";

describe("EventWithInvalidCurrentStateTest", () => {
  let klass: any;
  let machine: any;
  let event: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling");
    machine.events.append((event = new Event(machine, "ignite")));
    event.transition({ parked: "idling" });
    object = new klass();
    object.state = "invalid";
  });

  it("should raise exception when checking availability", async () => {
    const exception: any = await assertRaises(ArgumentError, async () => {
      await event.canFire(object);
    });
    expect(exception.message).toEqual('"invalid" is not a known state value');
  });

  it("should raise exception when finding transition", async () => {
    const exception: any = await assertRaises(ArgumentError, async () => {
      await event.transitionFor(object);
    });
    expect(exception.message).toEqual('"invalid" is not a known state value');
  });

  it("should raise exception when firing", async () => {
    const exception: any = await assertRaises(ArgumentError, async () => {
      await event.fire(object);
    });
    expect(exception.message).toEqual('"invalid" is not a known state value');
  });
});
