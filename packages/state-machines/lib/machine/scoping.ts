import { camelized } from "@blazetrails/ruby-compat/object";
import type { Machine } from "../machine.js";
import type { StateName } from "../namespaces.js";

/** @noRailsEquivalent PERMANENT */
export type Scope = (klass: object, values: unknown[]) => unknown;

export const Scoping = {
  /** @internal */
  defineScopes(this: Machine, customPlural: string | null = null): void {
    const plural = customPlural ?? this.pluralize(this.name);

    for (const kind of ["with", "without"] as const) {
      for (const suffix of new Set([this.name, plural])) {
        const method = camelized(`${kind}_${suffix}`);
        const scope =
          kind === "with" ? this.createWithScope(method) : this.createWithoutScope(method);
        if (!scope) continue;

        this.defineHelper(
          "class",
          method,
          (machine: Machine, klass: object, ...states: StateName[]) =>
            this.runScope(scope, machine, klass, states),
        );
      }
    }
  },

  /** @internal */
  createWithScope(this: Machine, _name: string): Scope | null {
    return null;
  },

  /** @internal */
  createWithoutScope(this: Machine, _name: string): Scope | null {
    return null;
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Scoping, null, "StateMachines::Machine::Scoping"]]);
