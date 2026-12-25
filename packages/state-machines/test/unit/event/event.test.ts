import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { Event } from "@blazetrails/state-machines/event";
import { AllMatcher, LoopbackMatcher } from "@blazetrails/state-machines/matcher";

describe("EventTest", () => {
  let machine: any;
  let event: any;

  beforeEach(() => {
    machine = new Machine(newClass());
    machine.events.append((event = new Event(machine, "ignite")));
    event.transition({ parked: "idling" });
  });

  it("should allow changing machine", () => {
    const newMachine: any = new Machine(newClass());
    event.machine = newMachine;
    expect(event.machine).toEqualRuby(newMachine);
  });

  it("should allow changing human name", () => {
    event.setHumanName("Stop");
    expect(event.humanName()).toEqual("Stop");
  });

  it("should provide matcher helpers during initialization", () => {
    let matchers: any = [];
    ((event: any) => {
      matchers = [event.all, event.any, event.same];
    })(event);
    expect(matchers).toEqualRuby([
      AllMatcher.instance(),
      AllMatcher.instance(),
      LoopbackMatcher.instance(),
    ]);
  });

  it("should use pretty inspect", () => {
    expect(event.inspect()).toMatch(
      "#<StateMachines::Event name=:ignite transitions=[:parked => :idling]>",
    );
  });
});
