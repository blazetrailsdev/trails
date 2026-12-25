import { describe, expect, expectTypeOf, it } from "vitest";
import { extend } from "@blazetrails/ruby-compat/include";
import {
  MacroMethods,
  type Machine,
  type StateMachineClassMethods,
  type StateMachineMethods,
} from "@blazetrails/state-machines";
import { ClassMethods, InstanceMethods } from "@blazetrails/state-machines/extensions";
import type { MachineClass } from "@blazetrails/state-machines/namespaces";
import type { Transition } from "@blazetrails/state-machines/transition";

type Shape = {
  name: "alarm_state";
  namespace: "alarm";
  action: "save";
  state: "active" | "first_gear";
  event: "enable" | "shift_up";
};

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface Vehicle extends StateMachineMethods<Shape> {}
class Vehicle {
  static {
    (extend(this, MacroMethods) as unknown as MachineClass).stateMachine(
      "alarm_state",
      { initial: "active", namespace: "alarm", action: "save" },
      (machine: Machine) => {
        machine.event("enable", (event) => event.transition({ active: "first_gear" }));
        machine.event("shift_up", (event) => event.transition({ first_gear: "active" }));
      },
    );
  }

  constructor() {
    this.initializeStateMachines();
  }

  async save(): Promise<boolean> {
    return true;
  }
}

function isAlwaysTrue(vehicle: Vehicle): boolean {
  // @ts-expect-error a promise is always truthy
  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  if (vehicle.canEnableAlarm()) return true;
  return false;
}

function definedNames(helpers: object, shared: object): string[] {
  const internal = ["TRANSIENT_VARIABLES", "initializeCopy"];
  return [...Object.keys(helpers), ...Object.keys(shared)].filter(
    (name) => !internal.includes(name),
  );
}

describe("StateMachineMethods", () => {
  const machine = (Vehicle as unknown as MachineClass).stateMachine("alarm_state");

  it("names every instance method the machine defines", () => {
    const names: Record<keyof StateMachineMethods<Shape>, true> = {
      alarm_state: true,
      isAlarmState: true,
      alarmStateEvents: true,
      alarmStateTransitions: true,
      alarmStatePaths: true,
      fireAlarmStateEvent: true,
      alarmStateName: true,
      humanAlarmStateName: true,
      alarmStateEvent: true,
      alarmStateEventTransition: true,
      isAlarmActive: true,
      isAlarmFirstGear: true,
      enableAlarm: true,
      enableAlarmBang: true,
      canEnableAlarm: true,
      enableAlarmTransition: true,
      enableAlarmRefusal: true,
      shiftUpAlarm: true,
      shiftUpAlarmBang: true,
      canShiftUpAlarm: true,
      shiftUpAlarmTransition: true,
      shiftUpAlarmRefusal: true,
      fireEvents: true,
      fireEventsBang: true,
      initializeStateMachines: true,
    };
    const defined = definedNames(machine._helperModules.instance.table, InstanceMethods);
    expect(Object.keys(names).sort()).toEqual(defined.sort());
  });

  it("names every class method the machine defines", () => {
    const names: Record<keyof StateMachineClassMethods<Shape>, true> = {
      humanAlarmStateName: true,
      humanAlarmStateEventName: true,
      stateMachines: true,
      stateMachine: true,
    };
    const defined = definedNames(machine._helperModules.class.table, {
      ...ClassMethods,
      ...MacroMethods,
    });
    expect(Object.keys(names).sort()).toEqual(defined.sort());
  });

  it("types the generated methods", async () => {
    const vehicle = new Vehicle();
    expectTypeOf(vehicle.isAlarmActive()).toEqualTypeOf<boolean>();
    expectTypeOf(vehicle.alarmStateName).toEqualTypeOf<"active" | "first_gear" | null>();
    expectTypeOf(vehicle.enableAlarm).returns.resolves.toEqualTypeOf<Transition | false>();
    expect(vehicle.isAlarmActive()).toBe(true);
    expect(await vehicle.canEnableAlarm()).toBe(true);
    expect(await vehicle.enableAlarm()).toBeTruthy();
    expect(vehicle.alarmStateName).toBe("first_gear");
  });

  it("rejects a guard question that is not awaited", () => {
    expect(isAlwaysTrue(new Vehicle())).toBe(true);
  });
});
