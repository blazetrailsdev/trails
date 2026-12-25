import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { Event } from "@blazetrails/state-machines/event";
import { rbObjDup } from "@blazetrails/ruby-compat/include";

describe("EventAfterBeingCopiedTest", () => {
  let machine: any;
  let event: any;
  let copiedEvent: any;

  beforeEach(() => {
    machine = new Machine(newClass());
    machine.events.append((event = new Event(machine, "ignite")));
    copiedEvent = rbObjDup(event);
  });

  it("should not have the same collection of branches", () => {
    expect(copiedEvent.branches).not.toBe(event.branches);
  });

  it("should not have the same collection of known states", () => {
    expect(copiedEvent.knownStates).not.toBe(event.knownStates);
  });
});
