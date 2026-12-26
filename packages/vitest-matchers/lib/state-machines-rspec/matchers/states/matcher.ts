import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rtest } from "@blazetrails/ruby-compat/object";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { StateMachinesIntrospector } from "../../state-machines-introspector.js";
import { extractOptionsBang, symInspect } from "../options.js";

export interface StateMatcherOptions {
  value?: unknown;
  on?: string;
}

export class Matcher {
  failureMessage: string | null = null;
  protected readonly states: string[];
  protected introspector!: StateMachinesIntrospector;
  private readonly options: StateMatcherOptions;

  constructor(states: (string | StateMatcherOptions)[]) {
    this.options = extractOptionsBang(states);
    this.states = states as string[];
  }

  description(): string {
    return this.states.map((state) => symInspect(state)).join(", ");
  }

  matches(subject: object): boolean {
    this.raiseIfMultipleValues();
    this.introspector = new StateMachinesIntrospector(subject, this.stateMachineScope());
    if (!this.matchesStates(this.states)) return false;
    return this.failureMessage === null;
  }

  matchesStates(_states: readonly string[]): boolean {
    throw new NotImplementedError(
      `subclasses of ${this.constructor.name} must override matchesStates`,
    );
  }

  protected stateMachineScope(): string | null {
    return this.options.on ?? null;
  }

  protected stateValue(): unknown {
    return this.options.value ?? null;
  }

  private raiseIfMultipleValues(): void {
    if (this.states.length > 1 && rtest(this.stateValue())) {
      throw new ArgumentError("cannot make value assertions on multiple states at once");
    }
  }
}
