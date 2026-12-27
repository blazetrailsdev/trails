import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { DiscardError, RecordNotDiscarded, RecordNotUndiscarded } from "./errors.js";
import type { Model } from "./model.js";
import type { VERSION } from "./version.js";

export const Discard = { name: "Discard" } as {
  name: string;
  VERSION: typeof VERSION;
  DiscardError: typeof DiscardError;
  RecordNotDiscarded: typeof RecordNotDiscarded;
  RecordNotUndiscarded: typeof RecordNotUndiscarded;
  Model: typeof Model;
};

constSet(TopLevel, "Discard", Discard);
