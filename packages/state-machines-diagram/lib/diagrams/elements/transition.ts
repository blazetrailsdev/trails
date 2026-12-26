import { constSet, include, type Extended, type Included } from "@blazetrails/ruby-compat/include";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { Data } from "@blazetrails/ruby-compat/struct";
import { Check } from "../check.js";
import { Element, type ClassMethods } from "../element.js";
import { Diagrams } from "../../namespaces.js";

/** @noRailsEquivalent PERMANENT */
export interface TransitionMembers {
  sourceStateId: string;
  targetStateId: string;
  label?: string | null;
  guard?: string | null;
  action?: string | null;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Transition extends Omit<Included<typeof Element>, "toH"> {}

export class Transition extends Data.define(
  "sourceStateId",
  "targetStateId",
  "label",
  "guard",
  "action",
) {
  /** @noRailsEquivalent PERMANENT */
  declare static fromH: Extended<typeof ClassMethods>["fromH"];

  declare readonly sourceStateId: string;
  declare readonly targetStateId: string;
  declare readonly label: string | null;
  declare readonly guard: string | null;
  declare readonly action: string | null;

  constructor(members: TransitionMembers) {
    rbGetKwargs(members, ["sourceStateId", "targetStateId", "label", "guard", "action"], 2);
    const { sourceStateId, targetStateId, label = null, guard = null, action = null } = members;
    super({
      sourceStateId: Check.string(sourceStateId, "sourceStateId"),
      targetStateId: Check.string(targetStateId, "targetStateId"),
      label: Check.optionalString(label, "label"),
      guard: Check.optionalString(guard, "guard"),
      action: Check.optionalString(action, "action"),
    });
  }
}
include(Transition, Element);
constSet(Diagrams.Elements, "Transition", Transition);
