import { rbInspect, rbModName } from "@blazetrails/ruby-compat/object";
import { Error } from "@blazetrails/state-machines/error";
import type { Machine } from "@blazetrails/state-machines/machine";
import { symInspect } from "@blazetrails/state-machines/sym-inspect";

export class DirectStateAssignment extends Error {
  readonly machine: Machine;
  readonly attribute: string;
  readonly from: unknown;
  readonly to: unknown;

  constructor(
    object: object,
    { machine, from, to }: { machine: Machine; from: unknown; to: unknown },
  ) {
    const attribute = machine.attribute();
    super(object, buildMessage.call({ machine, attribute, from, to }, object));
    this.machine = machine;
    this.attribute = attribute;
    this.from = from;
    this.to = to;
  }
}

/** @internal */
function buildMessage(
  this: Pick<DirectStateAssignment, "machine" | "attribute" | "from" | "to">,
  object: object,
): string {
  const { machine, attribute, from, to } = this;
  return (
    `Cannot assign ${rbModName(object.constructor)}#${attribute} directly from ${rbInspect(from)} to ${rbInspect(to)} ` +
    `(state machine ${symInspect(machine.name)}). State changes go through events: fire one ` +
    `(record.<event> / record.<event>!) or set ${machine.attribute("event")} and save; in forms, ` +
    `permit ${machine.attribute("event")}, not ${attribute}. For data repair outside the state ` +
    "machine use update_column, update_columns, update_all or SQL (no callbacks run), " +
    "then reload live instances."
  );
}

export class PendingStateEvent extends Error {
  readonly machine: Machine;
  readonly event: string;

  constructor(
    object: object,
    machine: Machine,
    event: string,
    { operation = "becomes" }: { operation?: string } = {},
  ) {
    super(
      object,
      `Cannot call ${operation} on ${rbModName(object.constructor)} while state machine ${symInspect(machine.name)} ` +
        `has queued work (${machine.attribute("event")} = ${symInspect(event)}); ` +
        "save the record or clear the event first.",
    );
    this.machine = machine;
    this.event = event;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => DirectStateAssignment, null, "StateMachines::DirectStateAssignment"],
  [() => PendingStateEvent, null, "StateMachines::PendingStateEvent"],
]);
