import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { throwDataP } from "@blazetrails/ruby-compat/kernel-catch";
import type { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Journal } from "./journal.js";

export const CollectionGuard = {
  async perform(this: TransitionCollection, ...args: unknown[]): Promise<unknown> {
    try {
      return await rbCallSuper(this, CollectionGuard.perform, ...args);
    } catch (error) {
      if (throwDataP(error)) throw error;
      this.forEach((transition) => {
        if (transition.machine.isAuditTrail()) Journal.of(transition.object).forget(transition);
      });
      throw error;
    }
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => CollectionGuard, null, "StateMachines::AuditTrail::CollectionGuard"]]);
