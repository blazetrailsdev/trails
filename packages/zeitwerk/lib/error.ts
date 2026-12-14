import { NameError as RubyNameError } from "@blazetrails/ruby-compat/name-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

export class Error extends StandardError {}

export class ReloadingDisabledError extends Error {
  constructor() {
    super("can't reload, please call loader.enable_reloading before setup");
  }
}

export class NameError extends RubyNameError {}

export class SetupRequired extends Error {
  constructor() {
    super("please, finish your configuration and call Zeitwerk::Loader#setup once all is ready");
  }
}

export class ConflictingNamespaceDefinitionError extends Error {
  constructor(
    cpath: string | null,
    { location, conflictingFile }: { location: string | null; conflictingFile: string },
  ) {
    if (location != null) {
      super(
        `conflicting namespace definition for ${cpath}: ${conflictingFile} conflicts with ${location}`,
      );
    } else {
      super(
        `conflicting namespace definition for ${cpath}: ${conflictingFile} conflicts with an already defined namespace`,
      );
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [
    () => ConflictingNamespaceDefinitionError,
    null,
    "Zeitwerk::ConflictingNamespaceDefinitionError",
  ],
  [() => Error, null, "Zeitwerk::Error"],
  [() => NameError, null, "Zeitwerk::NameError"],
  [() => ReloadingDisabledError, null, "Zeitwerk::ReloadingDisabledError"],
  [() => SetupRequired, null, "Zeitwerk::SetupRequired"],
]);
