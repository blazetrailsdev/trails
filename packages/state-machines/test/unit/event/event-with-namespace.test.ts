import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Event } from "@blazetrails/state-machines/event";

describe("EventWithNamespaceTest", () => {
  let klass: any;
  let machine: any;
  let event: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, { namespace: "alarm" });
    machine.events.append((event = new Event(machine, "enable")));
    object = new klass();
  });

  it("should have a name", () => {
    expect(event.name).toEqual("enable");
  });

  it("should have a qualified name", () => {
    expect(event.qualifiedName).toEqual("enable_alarm");
  });

  it("should namespace predicate", () => {
    expect(object).toRespondTo("canEnableAlarm");
  });

  it("should namespace transition accessor", () => {
    expect(object).toRespondTo("enableAlarmTransition");
  });

  it("should namespace action", () => {
    expect(object).toRespondTo("enableAlarm");
  });

  it("should namespace bang action", () => {
    expect(object).toRespondTo("enableAlarmBang");
  });
});
