import { include, rbModAncestors } from "@blazetrails/ruby-compat/include";
import { rbModToS } from "@blazetrails/ruby-compat/object";
import type { AASMClass } from "./namespaces.js";
import { ActiveRecordPersistence } from "./persistence/active-record-persistence.js";
import { PlainPersistence } from "./persistence/plain-persistence.js";
import "./persistence/base.js";

export const Persistence = {
  loadPersistence(base: AASMClass): void {
    const hierarchy = rbModAncestors(base).map((klass) =>
      rbModToS(klass as abstract new () => unknown),
    );

    if (hierarchy.includes("ActiveRecord::Base")) {
      this.includePersistence(base, "active_record");
    } else {
      this.includePersistence(base, "plain");
    }
  },

  /** @internal */
  includePersistence(base: AASMClass, type: string): void {
    include(base, this.constantize(`${this.capitalize(type)}Persistence`));
  },

  /** @internal */
  capitalize(stringOrSymbol: string): string {
    return stringOrSymbol
      .split("_")
      .map((segment) => segment[0].toUpperCase() + segment.slice(1))
      .join("");
  },

  /** @internal */
  constantize(string: string): object {
    const persistences = { ActiveRecordPersistence, PlainPersistence };
    return persistences[string as keyof typeof persistences];
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Persistence, null, "AASM::Persistence"]]);
