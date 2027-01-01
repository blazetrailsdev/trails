import { Attributes, Model } from "@blazetrails/activemodel";
import type { AttributesClassHalf } from "@blazetrails/activemodel/attributes";
import { extend, include } from "@blazetrails/ruby-compat/include";
import {
  MacroMethods,
  type StateMachineMethods,
  type Transition,
} from "@blazetrails/state-machines";
import "@blazetrails/state-machines-activemodel";
import { describe, expectTypeOf, it } from "vitest";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface Vehicle extends StateMachineMethods<{
  state: "parked" | "first_gear";
  event: "shift_up";
}> {}

class Vehicle extends Model {
  declare speed: number | null;
  declare static attribute: AttributesClassHalf["attribute"];

  static {
    include(this, Attributes);
    this.attribute("state", "string");
    this.attribute("speed", "integer");

    extend(this, MacroMethods).stateMachine({ initial: "parked" }, (machine) => {
      machine.event("shift_up", (event) => event.transition({ parked: "first_gear" }));
      machine.state("first_gear", (state) => {
        state.validates("speed", { numericality: { greaterThan: 0 } });
      });
    });
  }
}

describe("a state machine on an Active Model class", () => {
  it("types a predicate for each state and the methods of each event", () => {
    const vehicle = new Vehicle();
    expectTypeOf(vehicle.isParked()).toEqualTypeOf<boolean>();
    expectTypeOf(vehicle.isFirstGear()).toEqualTypeOf<boolean>();
    expectTypeOf(vehicle.shiftUp()).toEqualTypeOf<Promise<Transition | false>>();
    expectTypeOf(vehicle.canShiftUp()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(vehicle.stateName).toEqualTypeOf<"parked" | "first_gear" | null>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'shift_down' for a Vehicle
    void vehicle.shiftDown();
  });

  it("keeps the members of the model", () => {
    const vehicle = new Vehicle({ speed: 10 });
    expectTypeOf(vehicle.isValid()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(vehicle.speed).toEqualTypeOf<number | null>();
    expectTypeOf(Vehicle.attribute).toBeCallableWith("color", "string");
  });
});
