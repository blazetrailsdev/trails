import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineWithNamespaceTest", () => {
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, { namespace: "alarm", initial: "active" }, (machine: any) => {
      machine.event("enable", (event: any) => event.transition({ off: "active" }));
      machine.event("disable", (event: any) => event.transition({ active: "off" }));
    });
    object = new klass();
  });

  it("should namespace state predicates", () => {
    for (const name of ["isAlarmActive", "isAlarmOff"]) {
      expect(object).toRespondTo(name);
    }
  });

  it("should namespace event checks", () => {
    for (const name of ["canEnableAlarm", "canDisableAlarm"]) {
      expect(object).toRespondTo(name);
    }
  });

  it("should namespace event transition readers", () => {
    for (const name of ["enableAlarmTransition", "disableAlarmTransition"]) {
      expect(object).toRespondTo(name);
    }
  });

  it("should namespace events", () => {
    for (const name of ["enableAlarm", "disableAlarm"]) {
      expect(object).toRespondTo(name);
    }
  });

  it("should namespace bang events", () => {
    for (const name of ["enableAlarmBang", "disableAlarmBang"]) {
      expect(object).toRespondTo(name);
    }
  });
});
