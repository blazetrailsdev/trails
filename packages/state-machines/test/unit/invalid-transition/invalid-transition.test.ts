import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { InvalidTransition } from "@blazetrails/state-machines/error";

describe("InvalidTransitionTest", () => {
  let klass: any;
  let machine: any;
  let state: any;
  let object: any;
  let invalidTransition: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    state = machine.state("parked");
    machine.event("ignite");
    object = new klass();
    object.state = "parked";
    invalidTransition = new InvalidTransition(object, machine, "ignite");
  });

  it("should have an object", () => {
    expect(invalidTransition.object).toEqualRuby(object);
  });

  it("should have a machine", () => {
    expect(invalidTransition.machine).toEqualRuby(machine);
  });

  it("should have an event", () => {
    expect(invalidTransition.event).toEqual("ignite");
  });

  it("should have a qualified event", () => {
    expect(invalidTransition.qualifiedEvent).toEqual("ignite");
  });

  it("should have no reason without a recorded refusal", () => {
    expect(invalidTransition.reason).toBeNull();
  });

  it("should have the reason recorded for the event", async () => {
    await machine.event("ignite").fire(object);
    expect(new InvalidTransition(object, machine, "ignite").reason).toEqual("noTransition");
  });

  it("should have a from value", () => {
    expect(invalidTransition.from).toEqual("parked");
  });

  it("should have a from name", () => {
    expect(invalidTransition.fromName).toEqual("parked");
  });

  it("should have a qualified from name", () => {
    expect(invalidTransition.qualifiedFromName).toEqual("parked");
  });

  it("should generate a message", () => {
    expect(invalidTransition.message).toEqual("Cannot transition state via :ignite from :parked");
  });
});
