import { beforeEach, describe, expect, it } from "vitest";
import { Validations } from "@blazetrails/activemodel/validations";
import { include } from "@blazetrails/ruby-compat/include";

import { attrAccessor, newModel } from "./test-helper.js";

describe("HumanNamePreservationTest", () => {
  let model: any;

  beforeEach(() => {
    model = newModel((klass: any) => {
      include(klass, Validations);
      attrAccessor(klass, "status");
    });
  });

  it("should preserve custom state human name when using activemodel integration", () => {
    ((klass: any) => {
      klass.stateMachine("status", { initial: "pending" }, (m: any) => {
        m.state("pending", { humanName: "My Custom Pending" });
        m.state("approved");
      });
    })(model);
    const machine: any = model.stateMachine("status");
    expect(machine.states.get("pending").humanName(model)).toEqual("My Custom Pending");
  });

  it("should preserve custom event human name when using activemodel integration", () => {
    ((klass: any) => {
      klass.stateMachine("status", { initial: "pending" }, (m: any) => {
        m.event("approve", { humanName: "Grant Authorization" }, (event: any) => {
          event.transition({ pending: "approved" });
        });
        m.event("reject", (event: any) => {
          event.transition({ pending: "rejected" });
        });
      });
    })(model);
    const machine: any = model.stateMachine("status");
    expect(machine.events.get("approve").humanName(model)).toEqual("Grant Authorization");
  });

  it("regression issue 37 hard coded human name preserved", () => {
    ((klass: any) => {
      klass.stateMachine("status", (m: any) => {
        m.state("pending", { humanName: "Pending Approval" });
        m.state("active", { humanName: "Active State" });
        m.event("activate", { humanName: "Activate Now" }, (event: any) => {
          event.transition({ pending: "active" });
        });
      });
    })(model);
    const machine: any = model.stateMachine("status");
    expect(machine.states.get("pending").humanName(model)).toEqual("Pending Approval");
    expect(machine.states.get("active").humanName(model)).toEqual("Active State");
    expect(machine.events.get("activate").humanName(model)).toEqual("Activate Now");
  });
});
