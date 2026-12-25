import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbInspect, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

export class Error extends StandardError {}

export class GateNotFound extends Error {
  constructor(actor: unknown) {
    super(`Could not find gate for ${rbInspect(actor)}`);
  }
}

export class ReservedKeyError extends ArgumentError {
  readonly key: string;

  constructor(key: unknown) {
    const name = rbObjAsString(key);
    super(
      `${rbInspect(name)} is reserved for Flipper's internal use and cannot be used as a feature name`,
    );
    this.key = name;
  }
}

export class DuplicateGroup extends Error {}

export class NamedInstanceNotFound extends Error {}

export class InvalidNamedInstanceName extends Error {}

export class InvalidConfigurationValue extends Error {
  constructor(message: string | null = null) {
    const default_ = "Configuration value is not valid.";
    super(message ?? default_);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => DuplicateGroup, null, "Flipper::DuplicateGroup"],
  [() => Error, null, "Flipper::Error"],
  [() => GateNotFound, null, "Flipper::GateNotFound"],
  [() => InvalidConfigurationValue, null, "Flipper::InvalidConfigurationValue"],
  [() => InvalidNamedInstanceName, null, "Flipper::InvalidNamedInstanceName"],
  [() => NamedInstanceNotFound, null, "Flipper::NamedInstanceNotFound"],
  [() => ReservedKeyError, null, "Flipper::ReservedKeyError"],
]);
