import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import {
  StateMachinesIntrospector,
  StateMachinesIntrospectorError,
} from "../../state-machines-introspector.js";
import { extractOptions, symInspect } from "../options.js";

export interface EventMatcherOptions {
  when?: string;
  on?: string;
}

export class Matcher {
  failureMessage: string | null = null;
  protected readonly events: string[];
  protected introspector!: StateMachinesIntrospector;
  private readonly options: EventMatcherOptions;

  constructor(events: readonly (string | EventMatcherOptions)[]) {
    [this.events, this.options] = extractOptions(events);
  }

  async matches(subject: object): Promise<boolean> {
    this.introspector = new StateMachinesIntrospector(subject, this.stateMachineScope);
    this.enterWhenState();
    if (this.isUndefinedEvents()) return false;
    if (!(await this.matchesEvents(this.events))) return false;
    return this.failureMessage === null;
  }

  async matchesEvents(_events: readonly string[]): Promise<boolean> {
    throw new NotImplementedError(
      `subclasses of ${this.constructor.name} must override matchesEvents`,
    );
  }

  description(): string {
    let message = this.events.map((event) => symInspect(event)).join(", ");
    if (this.stateName !== null) message += ` when ${symInspect(this.stateName)}`;
    return message;
  }

  protected get stateMachineScope(): string | null {
    return this.options.on ?? null;
  }

  private enterWhenState(): void {
    if (this.stateName === null) return;
    const whenState = this.introspector.state(this.stateName);
    if (whenState === undefined) {
      throw new StateMachinesIntrospectorError(
        `${this.introspector.subjectClass} does not define state: ${this.stateName}`,
      );
    }
    this.introspector.enterState(whenState);
  }

  private get stateName(): string | null {
    return this.options.when ?? null;
  }

  private isUndefinedEvents(): boolean {
    const undefinedEvents = this.introspector.undefinedEvents(this.events);
    if (undefinedEvents.length > 0) {
      this.failureMessage =
        `state_machine: ${this.introspector.stateMachineAttribute()} ` +
        `does not define events: ${undefinedEvents.join(", ")}`;
    }
    return undefinedEvents.length > 0;
  }
}
