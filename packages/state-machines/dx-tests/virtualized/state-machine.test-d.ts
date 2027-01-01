import { Base } from "@blazetrails/activerecord";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods, type Transition } from "@blazetrails/state-machines";
import { describe, expectTypeOf, it } from "vitest";

class Vehicle extends Base {
  static {
    extend(this, MacroMethods).stateMachine({ initial: "parked" }, (machine) => {
      machine.event("ignite", (event) => event.transition({ parked: "idling" }));
    });
  }
}

class Car extends Vehicle {
  static {
    this.stateMachine((machine) => {
      machine.event("shift_up", (event) => event.transition({ idling: "first_gear" }));
    });
  }
}

describe("stateMachine", () => {
  it("types a predicate for each state and the methods of each event", () => {
    const vehicle = new Vehicle();
    expectTypeOf(vehicle.isParked()).toEqualTypeOf<boolean>();
    expectTypeOf(vehicle.ignite()).toEqualTypeOf<Promise<Transition | false>>();
    expectTypeOf(Vehicle.humanStateName("idling")).toEqualTypeOf<string>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'praked?' for a Vehicle
    vehicle.isPraked();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'ingite' for a Vehicle
    void vehicle.ingite();
  });

  it("types what a subclass adds to the machine it reopens", () => {
    const car = new Car();
    expectTypeOf(car.isFirstGear()).toEqualTypeOf<boolean>();
    expectTypeOf(car.shiftUp()).toEqualTypeOf<Promise<Transition | false>>();
    expectTypeOf(car.isParked()).toEqualTypeOf<boolean>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'first_gear?' for a Vehicle
    new Vehicle().isFirstGear();
  });
});
