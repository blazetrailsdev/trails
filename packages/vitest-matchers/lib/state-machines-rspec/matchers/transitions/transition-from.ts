import { rbModToS, rbObjAsString } from "@blazetrails/ruby-compat/object";
import {
  StateMachinesIntrospector,
  StateMachinesIntrospectorError,
} from "../../state-machines-introspector.js";
import { extractOptionsBang, symInspect } from "../options.js";

export interface TransitionFromOptions {
  toState?: string;
  onEvent?: string;
  on?: string;
}

export class HandleTransitionFromMatcher {
  failureMessage: string | null = null;
  readonly options: TransitionFromOptions;
  fromStates: (string | null)[];
  fromState: string | null = null;
  readonly stateMachineScope: string | null;
  private subject!: Record<string, unknown>;
  private introspector!: StateMachinesIntrospector;

  constructor(...values: (string | TransitionFromOptions)[]) {
    this.options = extractOptionsBang(values);
    this.fromStates = values as string[];
    this.stateMachineScope = this.options.on ?? null;
  }

  async matches(subject: object): Promise<boolean> {
    this.subject = subject as Record<string, unknown>;
    this.introspector = new StateMachinesIntrospector(subject, this.stateMachineScope);
    if (this.fromStates.length === 1 && this.fromStates[0] === "_any_") {
      this.fromStates = this.introspector.allStates();
    }
    for (const fromState of this.fromStates) {
      this.fromState = fromState;
      this.enterFromState();
      if (!(await this.isValidTransition())) return false;
      if (this.failureMessage !== null) break;
    }
    return this.failureMessage === null;
  }

  description(): string {
    let message = `transition state to :${this.options.toState ?? ""} from `;
    message += this.fromStates.map((state) => `:${state ?? ""}`).join(", ");
    message += ` on event :${this.options.onEvent ?? ""}`;
    if (this.stateMachineScope !== null) message += ` on ${symInspect(this.stateMachineScope)}`;
    return message;
  }

  async isValidTransition(): Promise<boolean> {
    const event = this.event();
    const toState = this.toState();
    const validTransition = await this.introspector.isValidTransition(event, toState);
    if (!validTransition) {
      this.failureMessage =
        "Expected to be able to transition state from: " +
        `${this.fromState ?? ""} to: ${rbObjAsString(toState)}, on_event: ${event}`;
    }
    return validTransition;
  }

  event(): string {
    const event = this.options.onEvent;
    if (event == null) {
      throw new StateMachinesIntrospectorError("Option :on_event cannot be nil");
    }
    if (!this.introspector.isEventDefined(event)) {
      throw new StateMachinesIntrospectorError(
        `${rbModToS(this.subject.constructor as new () => object)} does not define event :${event}`,
      );
    }
    return event;
  }

  toState(): unknown {
    const stateName = this.options.toState;
    if (stateName == null) {
      throw new StateMachinesIntrospectorError("Option :to_state cannot be nil");
    }
    const state = this.introspector.state(stateName);
    if (state === undefined) {
      throw new StateMachinesIntrospectorError(
        `${rbModToS(this.subject.constructor as new () => object)} does not define state: ${stateName}`,
      );
    }
    return state.value();
  }

  private enterFromState(): void {
    const state = this.introspector.state(this.fromState);
    if (state === undefined) {
      throw new StateMachinesIntrospectorError(
        `${rbModToS(this.subject.constructor as new () => object)} does not define state: ${this.fromState ?? ""}`,
      );
    }
    this.subject[this.introspector.stateMachineAttribute()] = state.value();
  }
}
