import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import {
  StateMachinesIntrospector,
  StateMachinesIntrospectorError,
  type IntrospectedState,
} from "../../state-machines-introspector.js";
import { extractOptions, symInspect } from "../options.js";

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
  private introspector!: StateMachinesIntrospector;

  constructor(...values: (string | TransitionFromOptions)[]) {
    [this.fromStates, this.options] = extractOptions(values);
    this.stateMachineScope = this.options.on ?? null;
  }

  async matches(subject: object): Promise<boolean> {
    this.introspector = new StateMachinesIntrospector(subject, this.stateMachineScope);
    if (this.fromStates.length === 1 && this.fromStates[0] === "_any_") {
      this.fromStates = this.introspector.allStates();
    }
    for (const fromState of this.fromStates) {
      this.fromState = fromState;
      this.introspector.enterState(this.definedState(fromState));
      if (!(await this.isValidTransition())) return false;
    }
    return this.failureMessage === null;
  }

  description(): string {
    let message = `transition state to :${this.options.toState} from `;
    message += this.fromStates.map((state) => `:${state ?? ""}`).join(", ");
    message += ` on event :${this.options.onEvent}`;
    if (this.stateMachineScope !== null) message += ` on ${symInspect(this.stateMachineScope)}`;
    return message;
  }

  private async isValidTransition(): Promise<boolean> {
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

  private event(): string {
    const event = this.options.onEvent;
    if (event == null) {
      throw new StateMachinesIntrospectorError("Option :on_event cannot be nil");
    }
    if (!this.introspector.isEventDefined(event)) {
      throw new StateMachinesIntrospectorError(
        `${this.introspector.subjectClass} does not define event :${event}`,
      );
    }
    return event;
  }

  private toState(): unknown {
    const stateName = this.options.toState;
    if (stateName == null) {
      throw new StateMachinesIntrospectorError("Option :to_state cannot be nil");
    }
    return this.definedState(stateName).value();
  }

  private definedState(name: string | null): IntrospectedState {
    const state = this.introspector.state(name);
    if (state === undefined) {
      throw new StateMachinesIntrospectorError(
        `${this.introspector.subjectClass} does not define state: ${name ?? ""}`,
      );
    }
    return state;
  }
}
