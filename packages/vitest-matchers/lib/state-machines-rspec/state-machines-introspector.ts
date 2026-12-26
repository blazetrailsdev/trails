import { camelized, rbModToS } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

export class StateMachinesIntrospectorError extends StandardError {}

export interface IntrospectedState {
  readonly name: string | null;
  value(): unknown;
}

interface IntrospectedMachine {
  readonly states: Iterable<IntrospectedState>;
  attribute(): string;
}

interface IntrospectedClass {
  stateMachine(): IntrospectedMachine;
  readonly stateMachines: { get(name: string): IntrospectedMachine | null | undefined };
}

const predicate = (event: string): string => camelized(`can_${event}`);

export class StateMachinesIntrospector {
  private readonly subject: Record<string, unknown>;
  private readonly stateMachineName: string | null;

  constructor(subject: object, stateMachineName: string | null = null) {
    this.subject = subject as Record<string, unknown>;
    this.stateMachineName = stateMachineName;
  }

  get subjectClass(): string {
    return rbModToS(this.subject.constructor as new () => object);
  }

  stateMachineAttribute(): string {
    return this.stateMachine().attribute();
  }

  currentStateValue(): unknown {
    return this.subject[this.stateMachineAttribute()];
  }

  enterState(state: IntrospectedState): void {
    this.subject[this.stateMachineAttribute()] = state.value();
  }

  allStates(): (string | null)[] {
    return [...this.stateMachine().states].map((state) => state.name);
  }

  state(name: string | null): IntrospectedState | undefined {
    return [...this.stateMachine().states].find((s) => s.name === name);
  }

  undefinedStates(states: readonly string[]): string[] {
    return states.filter((s) => !this.isStateDefined(s));
  }

  definedStates(states: readonly string[]): string[] {
    return states.filter((s) => this.isStateDefined(s));
  }

  undefinedEvents(events: readonly string[]): string[] {
    return events.filter((e) => !this.isEventDefined(e));
  }

  async validEvents(events: readonly string[]): Promise<string[]> {
    const valid: string[] = [];
    for (const e of events) if (await this.isValidEvent(e)) valid.push(e);
    return valid;
  }

  async invalidEvents(events: readonly string[]): Promise<string[]> {
    const invalid: string[] = [];
    for (const e of events) if (!(await this.isValidEvent(e))) invalid.push(e);
    return invalid;
  }

  isEventDefined(event: string): boolean {
    return predicate(event) in this.subject;
  }

  async isValidTransition(event: string, toState: unknown): Promise<boolean> {
    await (this.subject[camelized(event)] as () => unknown).call(this.subject);
    return this.currentStateValue() === toState;
  }

  private stateMachine(): IntrospectedMachine {
    const klass = this.subject.constructor as unknown as IntrospectedClass;
    if (this.stateMachineName === null) return klass.stateMachine();
    const machine = klass.stateMachines.get(this.stateMachineName);
    if (machine == null) {
      throw new StateMachinesIntrospectorError(
        `${this.subjectClass} does not have a state machine defined on ${this.stateMachineName}`,
      );
    }
    return machine;
  }

  private isStateDefined(stateName: string): boolean {
    return this.state(stateName) !== undefined;
  }

  private async isValidEvent(event: string): Promise<unknown> {
    return (this.subject[predicate(event)] as () => unknown).call(this.subject);
  }
}
