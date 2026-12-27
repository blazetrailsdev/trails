import { StandardError } from "@blazetrails/ruby-compat/standard-error";

export class DiscardError extends StandardError {}

export class RecordNotDiscarded extends DiscardError {
  readonly record: unknown;

  constructor(message: string | null = null, record: unknown = null) {
    super(message ?? undefined);
    this.record = record;
  }
}

export class RecordNotUndiscarded extends DiscardError {
  readonly record: unknown;

  constructor(message: string | null = null, record: unknown = null) {
    super(message ?? undefined);
    this.record = record;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => DiscardError, null, "Discard::DiscardError"],
  [() => RecordNotDiscarded, null, "Discard::RecordNotDiscarded"],
  [() => RecordNotUndiscarded, null, "Discard::RecordNotUndiscarded"],
]);
