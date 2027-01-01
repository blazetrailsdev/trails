import { Base } from "@blazetrails/activerecord";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods, type Transition } from "@blazetrails/state-machines";
import { describe, expectTypeOf, it } from "vitest";

class Vehicle extends Base {
  static {
    extend(this, MacroMethods).stateMachine("status", { initial: "parked" }, (machine) => {
      machine.event("ignite", (event) => event.transition({ parked: "idling" }));
    });
  }
}

describe("stateMachine on a record", () => {
  it("types a predicate for each state and the methods of each event", () => {
    const vehicle = new Vehicle();
    expectTypeOf(vehicle.isIdling()).toEqualTypeOf<boolean>();
    expectTypeOf(vehicle.igniteBang()).toEqualTypeOf<Promise<Transition>>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'idlling?' for a Vehicle
    vehicle.isIdlling();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'ingite' for a Vehicle
    void vehicle.ingite();
  });

  it("types the scopes of each machine by its states", () => {
    const vehicles = Vehicle.where({ id: 1 });
    expectTypeOf(Vehicle.withStatus("parked")).toEqualTypeOf(vehicles);
    expectTypeOf(vehicles.withoutStatuses("parked", ["idling"])).toEqualTypeOf(vehicles);
    // @ts-expect-error no such state
    Vehicle.withStatus("praked");
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'with_state' for class Vehicle
    Vehicle.withState("parked");
  });
});
