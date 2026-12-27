import { DiscardError, RecordNotDiscarded, RecordNotUndiscarded } from "./errors.js";
import { Model } from "./model.js";
import { Discard } from "./namespaces.js";
import { VERSION } from "./version.js";

export { ClassMethods } from "./model.js";
export { Discard, DiscardError, Model, RecordNotDiscarded, RecordNotUndiscarded };

Object.assign(Discard, {
  VERSION,
  DiscardError,
  RecordNotDiscarded,
  RecordNotUndiscarded,
  Model,
});
