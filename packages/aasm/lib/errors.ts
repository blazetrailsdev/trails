import { rbInspect } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { stringToSym } from "@blazetrails/ruby-compat/symbol";
import type { AASMRecord } from "./namespaces.js";

export class UnknownStateMachineError extends RuntimeError {}

export class InvalidTransition extends RuntimeError {
  readonly object: AASMRecord;
  readonly eventName: string;
  readonly originatingState: string | null;
  readonly failures: readonly unknown[];
  readonly stateMachineName: string;

  constructor(
    object: AASMRecord,
    eventName: string,
    stateMachineName: string,
    failures: readonly unknown[] = [],
  ) {
    const originatingState = object.aasm(stateMachineName).currentState;
    const receiver = Object.assign(Object.create(new.target.prototype) as InvalidTransition, {
      object,
      eventName,
      originatingState,
      failures,
      stateMachineName,
    });
    super(
      `Event '${eventName}' cannot transition from '${originatingState ?? ""}'.` +
        (receiver.reasoning() ?? ""),
    );
    this.object = object;
    this.eventName = eventName;
    this.originatingState = originatingState;
    this.failures = failures;
    this.stateMachineName = stateMachineName;
  }

  reasoning(): string | null {
    if (this.failures.length === 0) return null;
    const failures = this.failures.map((failure) =>
      typeof failure === "string" && !failure.includes("#")
        ? rbInspect(stringToSym(failure))
        : rbInspect(failure),
    );
    return ` Failed callback(s): [${failures.join(", ")}].`;
  }
}

export class UndefinedState extends RuntimeError {}
export class UndefinedEvent extends UndefinedState {}
export class NoDirectAssignmentError extends RuntimeError {}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => InvalidTransition, null, "AASM::InvalidTransition"],
  [() => NoDirectAssignmentError, null, "AASM::NoDirectAssignmentError"],
  [() => UndefinedEvent, null, "AASM::UndefinedEvent"],
  [() => UndefinedState, null, "AASM::UndefinedState"],
  [() => UnknownStateMachineError, null, "AASM::UnknownStateMachineError"],
]);
