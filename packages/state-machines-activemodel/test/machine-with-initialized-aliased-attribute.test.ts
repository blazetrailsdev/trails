import { AttributeMethods, Model } from "@blazetrails/activemodel";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/object";
import { describe, expect, it } from "vitest";
import { extend, include } from "@blazetrails/ruby-compat/include";
import { Machine, MacroMethods } from "@blazetrails/state-machines";
import { attrAccessor, newModel } from "./test-helper.js";

describe("MachineWithInitializedAliasedAttributeTest", () => {
  it("should match original attribute value with attribute methods", () => {
    const model: any = newModel((klass: any) => {
      include(klass, AttributeMethods);
      klass.aliasAttribute("custom_status", "state");
    });
    const machine: any = new Machine(model, { initial: "parked", integration: "active-model" });
    machine.otherStates("started");
    const record: any = new model({ custom_status: "started" });
    expect(record.isState("parked")).toBeFalsy();
    expect(record.isState("started")).toBeTruthy();
  });

  it("should not match original attribute value without attribute methods", () => {
    class Foo extends Model {
      static aliasAttribute(newName: string, oldName: string) {
        rbModDefineMethod(this.prototype, newName, {
          get(this: any) {
            return this[oldName];
          },
          set(this: any, value: any) {
            this[oldName] = value;
          },
        });
      }

      static {
        extend(this, MacroMethods);
        attrAccessor(this, "state");
        this.aliasAttribute("custom_status", "state");
      }
    }
    const model: any = Foo;
    const machine: any = new Machine(model, { initial: "parked", integration: "active-model" });
    machine.otherStates("started");
    const record: any = new model({ custom_status: "started" });
    expect(record.isState("parked")).toBeTruthy();
    expect(record.isState("started")).toBeFalsy();
  });
});
