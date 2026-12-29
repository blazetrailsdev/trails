import type { Machine } from "@blazetrails/state-machines/machine";
import {
  MacroMethods,
  type StateMachineMethods,
  type Transition,
} from "@blazetrails/state-machines";
import { describe, expectTypeOf, it } from "vitest";

type Shape = { state: "parked" | "idling"; event: "park" | "ignite" };
declare const vehicle: StateMachineMethods<Shape>;

describe("StateMachineMethods", () => {
  it("types what the machine defines", () => {
    expectTypeOf(vehicle.ignite()).toEqualTypeOf<Promise<Transition | false>>();
    expectTypeOf(vehicle.igniteBang()).toEqualTypeOf<Promise<Transition>>();
    expectTypeOf(vehicle.canPark()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(vehicle.isParked()).toEqualTypeOf<boolean>();
    expectTypeOf(vehicle.stateName).toEqualTypeOf<"parked" | "idling" | null>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'crash'
    vehicle.crash();
  });

  it("is declared with a macro", () => {
    expectTypeOf(MacroMethods.stateMachine).returns.toEqualTypeOf<Machine>();
  });
});
