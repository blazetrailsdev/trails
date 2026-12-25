import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Event } from "@blazetrails/state-machines/event";

describe("EventByDefaultTest", () => {
  let klass: any;
  let machine: any;
  let event: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.events.append((event = new Event(machine, "ignite")));
    object = new klass();
  });

  it("should have a machine", () => {
    expect(event.machine).toEqualRuby(machine);
  });

  it("should have a name", () => {
    expect(event.name).toEqual("ignite");
  });

  it("should have a qualified name", () => {
    expect(event.qualifiedName).toEqual("ignite");
  });

  it("should have a human name", () => {
    expect(event.humanName()).toEqual("ignite");
  });

  it("should not have any branches", () => {
    expect(event.branches).toHaveLength(0);
  });

  it("should have no known states", () => {
    expect(event.knownStates).toHaveLength(0);
  });

  it("should not be able to fire", async () => {
    expect(await event.canFire(object)).toBeFalsy();
  });

  it("should not have a transition", async () => {
    expect(await event.transitionFor(object)).toBeNull();
  });

  it("should define a predicate", () => {
    expect(object).toRespondTo("canIgnite");
  });

  it("should define a transition accessor", () => {
    expect(object).toRespondTo("igniteTransition");
  });

  it("should define an action", () => {
    expect(object).toRespondTo("ignite");
  });

  it("should define a bang action", () => {
    expect(object).toRespondTo("igniteBang");
  });
});
