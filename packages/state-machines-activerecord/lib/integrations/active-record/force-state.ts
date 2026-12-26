import type { Base } from "@blazetrails/activerecord";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { classModule } from "@blazetrails/ruby-compat/include";
import { rbModName } from "@blazetrails/ruby-compat/object";
import type { Machine } from "@blazetrails/state-machines/machine";
import type { MachineClass, StateName } from "@blazetrails/state-machines/namespaces";
import { symInspect } from "@blazetrails/state-machines/sym-inspect";
import { StateGuard } from "./state-guard.js";

export class ForceState {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  async forceStateBang(
    this: Base,
    state: StateName,
    { machine = null }: { machine?: string | null } = {},
  ): ReturnType<Base["saveBang"]> {
    const target = ForceState.machineFor(this, machine);
    StateGuard.ensureNoQueuedWorkBang(this, { operation: "force_state!" });
    target.write(this, "state", target.states.fetch(state).value());
    return this.saveBang();
  }

  static machineFor(record: object, name: string | null): Machine {
    const machines = (record.constructor as MachineClass).stateMachines;
    if (name === null && machines.size === 1) return [...machines.values()][0];

    const machine = name === null ? undefined : machines.get(name);
    if (machine != null) return machine;

    const names = [...machines.keys()].map((key) => symInspect(key)).join(", ");
    if (name === null) {
      throw new ArgumentError(
        `${rbModName(record.constructor)} has several state machines (${names}); pass machine:`,
      );
    }

    throw new ArgumentError(
      `${rbModName(record.constructor)} has no state machine ${symInspect(name)}`,
    );
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => ForceState, null, "StateMachines::Integrations::ActiveRecord::ForceState"],
]);
