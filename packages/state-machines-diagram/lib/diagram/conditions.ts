import { rtest } from "@blazetrails/ruby-compat/object";
import type { GuardConditions } from "@blazetrails/state-machines/branch";
import type { Callable } from "@blazetrails/state-machines/eval-helpers";

export const Conditions = {
  conditionsOf(condition: GuardConditions["if"]): readonly Callable[] {
    if (!rtest(condition)) return [];

    return Array.isArray(condition) ? (condition as readonly Callable[]) : [condition as Callable];
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Conditions, null, "StateMachines::Diagram::Conditions"]]);
