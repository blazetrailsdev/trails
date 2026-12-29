import { rbObjIvarDefined, rbObjIvarGet, rbObjIvarSet } from "@blazetrails/ruby-compat/object";
import type { AASMRecord } from "../namespaces.js";

export const PlainPersistence = {
  aasmReadState(this: AASMRecord, name = "default"): string | null {
    const current = rbObjIvarDefined(this.aasm(name), `@current_state_${name}`)
      ? (rbObjIvarGet(this.aasm(name), `@current_state_${name}`) as string | null)
      : null;
    if (current !== null) return current;
    return rbObjIvarSet(
      this.aasm(name),
      `@current_state_${name}`,
      this.aasm(name).enterInitialState(),
    ) as string;
  },

  aasmWriteState(this: AASMRecord, _newState: string, _name = "default"): boolean {
    return true;
  },

  aasmWriteStateWithoutPersistence(this: AASMRecord, newState: string, name = "default"): string {
    return rbObjIvarSet(this.aasm(name), `@current_state_${name}`, newState) as string;
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => PlainPersistence, null, "AASM::Persistence::PlainPersistence"]]);
