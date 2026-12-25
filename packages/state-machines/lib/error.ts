import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import type { Event } from "./event.js";
import { Integrations } from "./integrations.js";
import type { Machine } from "./machine.js";
import type { MachineClass, RefusalReason } from "./namespaces.js";
import type { State } from "./state.js";
import { symInspect } from "./sym-inspect.js";

export class Error extends StandardError {
  readonly object: unknown;

  constructor(object: unknown, message: string | null = null) {
    super(message ?? undefined);
    this.object = object;
  }
}

export class IntegrationNotFound extends Error {
  constructor(name: unknown) {
    super(
      null,
      `${symInspect(name)} is an invalid integration. ${IntegrationNotFound.prototype.errorMessage()}`,
    );
  }

  validIntegrations(): string {
    return `Valid integrations are: ${symInspect(this.validIntegrationsName())}`;
  }

  validIntegrationsName(): string[] {
    return Integrations.list.map((integration) => integration.integrationName());
  }

  noIntegrations(): string {
    return "No integrations registered";
  }

  errorMessage(): string {
    if (Integrations.list.length === 0) {
      return this.noIntegrations();
    } else {
      return this.validIntegrations();
    }
  }
}

export class IntegrationError extends StandardError {}

export class InvalidEvent extends Error {
  readonly event: string;

  constructor(object: unknown, eventName: string) {
    super(object, `${symInspect(eventName)} is an unknown state machine event`);
    this.event = eventName;
  }
}

export class InvalidTransition extends Error {
  readonly machine: Machine;
  readonly from: unknown;
  readonly reason: RefusalReason | null;
  private _fromState: State;
  private _event: Event;

  constructor(object: object, machine: Machine, event: string) {
    const fromState = machine.states.matchBang(object);
    const from = machine.read(object, "state");
    const eventObject = machine.events.fetch(event);
    const reason = eventObject.refusal(object);
    const errors = machine.errorsFor(object);

    let message = `Cannot transition ${machine.name} via :${eventObject.name} from ${symInspect(fromState.name)}`;
    if (errors !== "") message += ` (Reason(s): ${errors})`;
    super(object, message);
    this.machine = machine;
    this._fromState = fromState;
    this.from = from;
    this._event = eventObject;
    this.reason = reason;
  }

  get event(): string {
    return this._event.name;
  }

  get qualifiedEvent(): string {
    return this._event.qualifiedName;
  }

  get fromName(): string | null {
    return this._fromState.name;
  }

  get qualifiedFromName(): string | null {
    return this._fromState.qualifiedName;
  }
}

export class InvalidParallelTransition extends Error {
  readonly events: string[];
  readonly reasons: Record<string, RefusalReason>;

  constructor(object: object, events: string[]) {
    super(object, `Cannot run events in parallel: ${events.join(", ")}`);
    this.events = events;
    this.reasons = this.refusalReasons(object, events);
  }

  private refusalReasons(object: object, events: string[]): Record<string, RefusalReason> {
    if (!("stateMachines" in object.constructor)) return {};

    const machines = [...(object.constructor as MachineClass).stateMachines.values()];
    const reasons: Record<string, RefusalReason> = {};
    for (const eventName of events) {
      let event: Event | null = null;
      for (const machine of machines) {
        event = machine.events.get(eventName, "qualifiedName");
        if (event) break;
      }
      const reason = event?.refusal(object);
      if (reason) reasons[eventName] = reason;
    }
    return reasons;
  }
}

export class InvalidContext extends NoMethodError {
  constructor(
    object: unknown,
    message: string | null = null,
    name: string | null = null,
    args: unknown[] = [],
  ) {
    super(message ?? undefined, name ?? undefined, args, false, { receiver: object });
  }

  get object(): unknown {
    return this.receiver();
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Error, null, "StateMachines::Error"],
  [() => IntegrationError, null, "StateMachines::IntegrationError"],
  [() => IntegrationNotFound, null, "StateMachines::IntegrationNotFound"],
  [() => InvalidContext, null, "StateMachines::InvalidContext"],
  [() => InvalidEvent, null, "StateMachines::InvalidEvent"],
  [() => InvalidParallelTransition, null, "StateMachines::InvalidParallelTransition"],
  [() => InvalidTransition, null, "StateMachines::InvalidTransition"],
]);
