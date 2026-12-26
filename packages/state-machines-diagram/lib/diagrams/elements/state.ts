import { include, type Included } from "@blazetrails/ruby-compat/include";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { Data } from "@blazetrails/ruby-compat/struct";
import { Check } from "../check.js";
import { Element } from "../element.js";

/** @noRailsEquivalent PERMANENT */
export interface StateMembers {
  id: string;
  label?: string | null;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface State extends Omit<Included<typeof Element>, "key" | "toH"> {}

export class State extends Data.define("id", "label") {
  declare static fromH: (hash: unknown) => State;

  declare readonly id: string;
  declare readonly label: string | null;

  constructor(members: StateMembers) {
    rbGetKwargs(members, ["id", "label"]);
    const { id, label = null } = members;
    super({ id: Check.string(id, "id"), label: Check.optionalString(label, "label") });
  }

  key(): string {
    return this.id;
  }
}
include(State, Element);
