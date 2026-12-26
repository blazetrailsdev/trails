import { constSet, include, type Extended, type Included } from "@blazetrails/ruby-compat/include";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { Data } from "@blazetrails/ruby-compat/struct";
import { Check } from "../check.js";
import { Element, type ClassMethods } from "../element.js";
import { Diagrams } from "../../namespaces.js";

/** @noRailsEquivalent PERMANENT */
export interface StateMembers {
  id: string;
  label?: string | null;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface State extends Omit<Included<typeof Element>, "key" | "toH"> {}

export class State extends Data.define("id", "label") {
  /** @noRailsEquivalent PERMANENT */
  declare static fromH: Extended<typeof ClassMethods>["fromH"];

  declare readonly id: string;
  declare readonly label: string | null;

  constructor(members: StateMembers) {
    rbGetKwargs(members, ["id", "label"], 1);
    const { id, label = null } = members;
    super({ id: Check.string(id, "id"), label: Check.optionalString(label, "label") });
  }

  key(): string {
    return this.id;
  }
}
include(State, Element);
constSet(Diagrams.Elements, "State", State);
