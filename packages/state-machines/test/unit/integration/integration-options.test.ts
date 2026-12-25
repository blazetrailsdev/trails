import { describe, expect, it } from "vitest";
import "../../test-helper.js";
import { classModule, include, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { Base } from "@blazetrails/state-machines/integrations/base";
import { Integrations } from "@blazetrails/state-machines/integrations";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises } from "../../support/assertions.js";

describe("IntegrationOptionsTest", () => {
  it("should have empty integration options by default", () => {
    class Integration {
      static readonly [classModule] = true;
    }
    include(Integration, Base);
    expect((Integration as any).integrationOptions()).toHaveLength(0);
  });

  it("should allow integration to define custom options", () => {
    class Integration {
      static readonly [classModule] = true;
      static integrationOptions() {
        return ["customOption", "anotherOption"];
      }
    }
    include(Integration, Base);
    expect(Integration.integrationOptions()).toEqual(["customOption", "anotherOption"]);
  });

  it("should accept integration specific options in state machine", () => {
    const model: any = newClass();
    class Integration {
      static readonly [classModule] = true;
      static integrationOptions() {
        return ["testOption"];
      }
      static matchingAncestors() {
        return [model];
      }
    }
    include(Integration, Base);
    try {
      Integrations.register(Integration);

      const machine = model.stateMachine({ testOption: true }, (machine: any) =>
        machine.state("active"),
      );

      expect(machine).toBeInstanceOf(Machine);
      expect(machine.name).toEqual("state");
      expect(machine.states.map((state: any) => state.name)).toContain("active");
    } finally {
      Integrations.reset();
    }
  });

  it("should reject unknown options", async () => {
    const model: any = newClass();
    const error = await assertRaises(ArgumentError, () => {
      model.stateMachine({ unknownOption: true }, (machine: any) => machine.state("active"));
    });
    expect(error.message).toMatch(/Unknown key: :unknownOption/);
  });

  it("should expose integration options when owner class is assigned", () => {
    let seen: any = null;
    const model: any = newClass();
    class Integration {
      static readonly [classModule] = true;
      static integrationOptions() {
        return ["testOption"];
      }
      static matchingAncestors() {
        return [model];
      }
      get ownerClass(): any {
        return (this as any)._ownerClass;
      }
      set ownerClass(klass: any) {
        seen = { ...(this as any).integrationOptions };
        rbCallSuper(
          this,
          Object.getOwnPropertyDescriptor(Integration.prototype, "ownerClass")!.set as any,
          klass,
        );
      }
    }
    include(Integration, Base);
    try {
      Integrations.register(Integration);

      const machine = model.stateMachine({ testOption: "value" }, (machine: any) =>
        machine.state("active"),
      );

      expect(seen).toEqual({ testOption: "value" });
      expect(machine.integrationOptions).toEqual({ testOption: "value" });
      expect(Object.isFrozen(machine.integrationOptions)).toBeTruthy();
    } finally {
      Integrations.reset();
    }
  });

  it("should have no integration options without integration", () => {
    const machine: any = new Machine(newClass());
    expect(machine.integrationOptions).toBeEmpty();
    expect(Object.isFrozen(machine.integrationOptions)).toBeTruthy();
  });
});
