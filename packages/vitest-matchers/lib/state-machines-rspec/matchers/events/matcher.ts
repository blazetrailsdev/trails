import { rbModToS } from "@blazetrails/ruby-compat/object";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import {
  StateMachinesIntrospector,
  StateMachinesIntrospectorError,
} from "../../state-machines-introspector.js";
import { extractOptionsBang, symInspect } from "../options.js";

export interface EventMatcherOptions {
  when?: string;
  on?: string;
}

export class Matcher {
  failureMessage: string | null = null;
  protected readonly events: string[];
  protected subject!: Record<string, unknown>;
  protected introspector!: StateMachinesIntrospector;
  private readonly options: EventMatcherOptions;

  constructor(events: (string | EventMatcherOptions)[]) {
    this.options = extractOptionsBang(events);
    this.events = events as string[];
  }

  async matches(subject: object): Promise<boolean> {
    this.subject = subject as Record<string, unknown>;
    this.introspector = new StateMachinesIntrospector(subject, this.stateMachineScope());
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
    const stateName = this.stateName();
    if (stateName !== null) message += ` when ${symInspect(stateName)}`;
    return message;
  }

  protected stateMachineScope(): string | null {
    return this.options.on ?? null;
  }

  private enterWhenState(): void {
    const stateName = this.stateName();
    if (stateName === null) return;
    const whenState = this.introspector.state(stateName);
    if (whenState === undefined) {
      throw new StateMachinesIntrospectorError(
        `${rbModToS(this.subject.constructor as new () => object)} does not define state: ${stateName}`,
      );
    }
    this.subject[this.introspector.stateMachineAttribute()] = whenState.value();
  }

  private stateName(): string | null {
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
