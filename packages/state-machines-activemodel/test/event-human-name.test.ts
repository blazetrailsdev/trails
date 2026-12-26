import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { I18n } from "@blazetrails/activemodel";
import { Validations } from "@blazetrails/activemodel/validations";
import { include } from "@blazetrails/ruby-compat/include";
import { Machine } from "@blazetrails/state-machines";
import { attrAccessor, newModel } from "./test-helper.js";

describe("EventHumanNameTest", () => {
  let model: any;

  beforeEach(() => {
    model = newModel((klass: any) => {
      include(klass, Validations);
      attrAccessor(klass, "status");
    });
  });

  it("should allow custom human name on event", () => {
    const machine: any = new Machine(model, "status", { initial: "parked" }, (m: any) => {
      m.event("start", { humanName: "Start Engine" }, (event: any) => {
        event.transition({ parked: "running" });
      });
      m.event("stop", (event: any) => {
        event.transition({ running: "parked" });
      });
      m.event("pause", { humanName: "Temporarily Pause" }, (event: any) => {
        event.transition({ running: "paused" });
      });
    });
    expect(machine.events.get("start").humanName(model)).toEqual("Start Engine");
    expect(machine.events.get("pause").humanName(model)).toEqual("Temporarily Pause");
  });

  it("should not override custom event human name with translation", () => {
    I18n.backend().storeTranslations("en", {
      activemodel: {
        state_machines: {
          events: {
            ignite: "Translation for Ignite",
            park: "Translation for Park",
            repair: "Translation for Repair",
          },
        },
      },
    });
    const machine: any = new Machine(model, "status", { initial: "parked" }, (m: any) => {
      m.event("ignite", { humanName: "Custom Ignition" }, (event: any) => {
        event.transition({ parked: "idling" });
      });
      m.event("park", (event: any) => {
        event.transition({ idling: "parked" });
      });
      m.event("repair", { humanName: "Custom Repair Process" }, (event: any) => {
        event.transition(new Map<any, any>([[event.any, "parked"]]));
      });
    });
    expect(machine.events.get("ignite").humanName(model)).toEqual("Custom Ignition");
    expect(machine.events.get("repair").humanName(model)).toEqual("Custom Repair Process");
    expect(machine.events.get("park").humanName(model)).toEqual("Translation for Park");
  });

  it("should allow custom event human name as string", () => {
    const machine: any = new Machine(model, "status", (m: any) => {
      m.event("activate", { humanName: "Turn On" });
    });
    expect(machine.events.get("activate").humanName(model)).toEqual("Turn On");
  });

  it("should allow custom event human name as lambda", () => {
    const machine: any = new Machine(model, "status", (m: any) => {
      m.event("process", {
        humanName: (event: any, klass: any) => {
          return `${klass.name}: ${event.name[0].toUpperCase()}${event.name.slice(1)} Action`;
        },
      });
    });
    expect(machine.events.get("process").humanName(model)).toEqual("Foo: Process Action");
  });

  it("should use default translation when no custom event human name", () => {
    const machine: any = new Machine(model, "status", (m: any) => {
      m.event("idle");
    });
    expect(machine.events.get("idle").humanName(model)).toEqual("idle");
  });

  it("should handle nil event human name", () => {
    const machine: any = new Machine(model, "status", (m: any) => {
      m.event("wait");
    });
    machine.events.get("wait").setHumanName(null);
    expect(machine.events.get("wait").humanName(model)).toBeNull();
  });

  it("should preserve event human name through multiple definitions", () => {
    const machine: any = new Machine(model, "status", { initial: "draft" });
    machine.event("publish", { humanName: "Make Public" }, (event: any) => {
      event.transition({ draft: "published" });
    });
    machine.event("publish", (event: any) => {
      event.transition({ pending: "published" });
    });
    expect(machine.events.get("publish").humanName(model)).toEqual("Make Public");
  });

  it("should work with state machine helper method", () => {
    ((klass: any) => {
      klass.stateMachine("status", { initial: "pending" }, (m: any) => {
        m.event("approve", { humanName: "Grant Approval" }, (event: any) => {
          event.transition({ pending: "approved" });
        });
        m.event("reject", (event: any) => {
          event.transition({ pending: "rejected" });
        });
      });
    })(model);
    const machine: any = model.stateMachine("status");
    expect(machine.events.get("approve").humanName(model)).toEqual("Grant Approval");
  });

  it("should handle complex i18n lookup with custom event human name", () => {
    I18n.backend().storeTranslations("en", {
      activemodel: {
        state_machines: {
          foo: { status: { events: { submit: "Model Specific Submit" } } },
          status: { events: { submit: "Machine Specific Submit" } },
          events: { submit: "Generic Submit" },
        },
      },
    });
    const machine: any = new Machine(model, "status", (m: any) => {
      m.event("submit", { humanName: "Send for Review" }, (event: any) => {
        event.transition({ draft: "pending" });
      });
    });
    expect(machine.events.get("submit").humanName(model)).toEqual("Send for Review");
  });

  afterEach(async () => {
    await I18n.backend().reloadBang();
  });
});
