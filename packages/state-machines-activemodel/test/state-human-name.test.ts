import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { I18n } from "@blazetrails/activemodel";
import { Validations } from "@blazetrails/activemodel/validations";
import { include } from "@blazetrails/ruby-compat/include";
import { Machine } from "@blazetrails/state-machines";
import { attrAccessor, newModel } from "./test-helper.js";

describe("StateHumanNameTest", () => {
  let model: any;

  beforeEach(() => {
    model = newModel((klass: any) => {
      include(klass, Validations);
      attrAccessor(klass, "status");
    });
  });

  it("should allow custom human name on state", () => {
    const machine: any = new Machine(model, "status", { initial: "pending" }, (m: any) => {
      m.state("pending", { humanName: "Awaiting Approval" });
      m.state("approved");
      m.state("rejected", { humanName: "Denied" });
    });
    expect(machine.states.get("pending").humanName(model)).toEqual("Awaiting Approval");
    expect(machine.states.get("rejected").humanName(model)).toEqual("Denied");
  });

  it("should not override custom human name with translation", () => {
    I18n.backend().storeTranslations("en", {
      activemodel: {
        state_machines: {
          states: {
            pending: "Translation for Pending",
            approved: "Translation for Approved",
            rejected: "Translation for Rejected",
          },
        },
      },
    });
    const machine: any = new Machine(model, "status", { initial: "pending" }, (m: any) => {
      m.state("pending", { humanName: "Custom Pending Name" });
      m.state("approved");
      m.state("rejected", { humanName: "Custom Rejected Name" });
    });
    expect(machine.states.get("pending").humanName(model)).toEqual("Custom Pending Name");
    expect(machine.states.get("rejected").humanName(model)).toEqual("Custom Rejected Name");
    expect(machine.states.get("approved").humanName(model)).not.toEqual("Custom Pending Name");
  });

  it("should allow custom human name as string", () => {
    const machine: any = new Machine(model, "status", (m: any) => {
      m.state("active", { humanName: "Currently Active" });
    });
    expect(machine.states.get("active").humanName(model)).toEqual("Currently Active");
  });

  it("should allow custom human name as lambda", () => {
    const machine: any = new Machine(model, "status", (m: any) => {
      m.state("processing", {
        humanName: (state: any, klass: any) => {
          return `${klass.name} is ${state.name.toUpperCase()}`;
        },
      });
    });
    expect(machine.states.get("processing").humanName(model)).toEqual("Foo is PROCESSING");
  });

  it("should use default translation when no custom human name", () => {
    const machine: any = new Machine(model, "status", (m: any) => {
      m.state("idle");
    });
    expect(machine.states.get("idle").humanName(model)).toEqual("idle");
  });

  it("should handle nil human name", () => {
    const machine: any = new Machine(model, "status", (m: any) => {
      m.state("waiting");
    });
    machine.states.get("waiting").setHumanName(null);
    expect(machine.states.get("waiting").humanName(model)).toBeNull();
  });

  it("should preserve human name through multiple state definitions", () => {
    const machine: any = new Machine(model, "status");
    machine.state("draft", { humanName: "Work in Progress" });
    machine.state("draft", () => {});
    expect(machine.states.get("draft").humanName(model)).toEqual("Work in Progress");
  });

  it("should work with state machine helper method", () => {
    ((klass: any) => {
      klass.stateMachine("status", { initial: "pending" }, (m: any) => {
        m.state("pending", { humanName: "Awaiting Review" });
        m.state("reviewed");
      });
    })(model);
    const machine: any = model.stateMachine("status");
    expect(machine.states.get("pending").humanName(model)).toEqual("Awaiting Review");
  });

  it("should handle complex i18n lookup with custom human name", () => {
    I18n.backend().storeTranslations("en", {
      activemodel: {
        state_machines: {
          foo: { status: { states: { pending: "Model Specific Pending" } } },
          status: { states: { pending: "Machine Specific Pending" } },
          states: { pending: "Generic Pending" },
        },
      },
    });
    const machine: any = new Machine(model, "status", (m: any) => {
      m.state("pending", { humanName: "Overridden Pending" });
    });
    expect(machine.states.get("pending").humanName(model)).toEqual("Overridden Pending");
  });

  afterEach(async () => {
    await I18n.backend().reloadBang();
  });
});
