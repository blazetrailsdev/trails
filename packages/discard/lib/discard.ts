import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { DiscardError, RecordNotDiscarded, RecordNotUndiscarded } from "./errors.js";
import { Model } from "./model.js";
import { VERSION } from "./version.js";

export type { DiscardMethods } from "./model.js";
export { ClassMethods } from "./model.js";
export { DiscardError, Model, RecordNotDiscarded, RecordNotUndiscarded };

/** @noRailsEquivalent PERMANENT */
export const Discard: {
  VERSION: typeof VERSION;
  DiscardError: typeof DiscardError;
  RecordNotDiscarded: typeof RecordNotDiscarded;
  RecordNotUndiscarded: typeof RecordNotUndiscarded;
  Model: typeof Model;
} = {
  /** @noRailsEquivalent PERMANENT */
  VERSION,
  DiscardError,
  RecordNotDiscarded,
  RecordNotUndiscarded,
  Model,
};

constSet(TopLevel, "Discard", Discard);
