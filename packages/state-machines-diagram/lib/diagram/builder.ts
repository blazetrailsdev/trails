import { unpack1 } from "@blazetrails/ruby-compat/array";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbModName, rtest } from "@blazetrails/ruby-compat/object";
import { strip } from "@blazetrails/ruby-compat/string/method-table";
import type { Branch } from "@blazetrails/state-machines/branch";
import type { CallbackType } from "@blazetrails/state-machines/callback";
import type { Event } from "@blazetrails/state-machines/event";
import type { Machine } from "@blazetrails/state-machines/machine";
import type { StateName } from "@blazetrails/state-machines/namespaces";
import type { State } from "@blazetrails/state-machines/state";
import type { Transition } from "../diagrams/elements/transition.js";
import { StateDiagram } from "../diagrams/state-diagram.js";
import {
  Introspection,
  type ByKind,
  type CallbackStep,
  type ConditionTokens,
} from "./introspection.js";
import { Labels } from "./labels.js";

/** @noRailsEquivalent PERMANENT */
export interface BuilderOptions {
  humanNames?: boolean | null;
}

/** @noRailsEquivalent PERMANENT */
export interface StateMetadata {
  name: StateName;
  label: string;
  initial: boolean;
  final: boolean;
}

/** @noRailsEquivalent PERMANENT */
export interface TransitionMetadata {
  transition: Transition;
  label: string;
  from: StateName;
  to: StateName;
  event: string;
  conditions: ConditionTokens;
  callbacks: ByKind<string>;
  callbackSequence: { kind: CallbackType; phase: CallbackStep["phase"]; text: string }[];
}

type EachTransition = [from: StateName, to: StateName, event: Event, branch: Branch];

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Builder extends Included<typeof Introspection> {}

export class Builder {
  static readonly NIL_STATE_ID = "nil_state";
  static readonly ESCAPED_ID = /^%(?:[0-9a-fA-F]{2})*$/;

  readonly machine: Machine;
  readonly options: BuilderOptions;
  diagram: StateDiagram | null = null;
  scope: string | null = null;
  stateMetadata: Map<string, StateMetadata> | null = null;
  transitionMetadata: TransitionMetadata[] | null = null;
  /** @noRailsEquivalent PERMANENT */
  private readonly mutex = new Mutex();

  static stateId(name: StateName): string {
    if (name === null) return this.NIL_STATE_ID;

    const value = name;
    if (!(
      value === StateDiagram.TERMINAL ||
      strip(value) === "" ||
      value === this.NIL_STATE_ID ||
      this.ESCAPED_ID.test(value)
    )) {
      return value;
    }

    return `%${unpack1(new TextEncoder().encode(value), "H*")}`;
  }

  constructor(machine: Machine, options: BuilderOptions = {}) {
    this.machine = machine;
    this.options = options;
  }

  async build(): Promise<StateDiagram> {
    return this.fill(null, this.statesOf(this.machine), this.eachTransition());
  }

  async buildState(state: State): Promise<StateDiagram> {
    const transitions = this.eachTransition().filter(([from, to]) =>
      [from, to].includes(state.name),
    );
    return this.fill(
      `State: ${Labels.stateText(state.name)}`,
      this.statesIn(transitions, [state]),
      transitions,
    );
  }

  async buildEvent(event: Event): Promise<StateDiagram> {
    const transitions = this.eachTransition().filter(([, , other]) => other === event);
    return this.fill(`Event: ${event.name}`, this.statesIn(transitions), transitions);
  }

  async buildBranch(branch: Branch, event: Event): Promise<StateDiagram> {
    const transitions = this.eachTransition().filter(([, , , other]) => other === branch);
    const position = event.branches.indexOf(branch);
    if (position === -1) throw new NoMethodError("undefined method '+' for nil");
    return this.fill(
      `Event: ${event.name}, branch ${position + 1}`,
      this.statesIn(transitions),
      transitions,
    );
  }

  /** @internal */
  private eachTransition(): EachTransition[] {
    return this.machine.events
      .map((event) =>
        this.eventTransitions(this.machine, event).map(([from, to, branch]): EachTransition => [
          from,
          to,
          event,
          branch,
        ]),
      )
      .flat();
  }

  /** @internal */
  private statesIn(transitions: readonly EachTransition[], focus: readonly State[] = []): State[] {
    const names = transitions.flatMap(([from, to]) => [from, to]);
    return this.statesOf(this.machine).filter(
      (state) => focus.includes(state) || names.includes(state.name),
    );
  }

  /** @internal */
  private async fill(
    scope: string | null,
    states: readonly State[],
    transitions: readonly EachTransition[],
  ): Promise<StateDiagram> {
    return this.mutex.synchronize(async () => {
      this.scope = scope;
      this.diagram = new StateDiagram({ title: this.diagramTitle() });
      this.stateMetadata = new Map();
      this.transitionMetadata = [];
      for (const it of states) this.addState(it);
      for (const [from, to, event, branch] of transitions) {
        await this.addTransition(from, to, event, branch);
      }
      return this.diagram;
    });
  }

  /** @internal */
  private diagramTitle(): string {
    return [rbModName(this.machine.ownerClass), this.machine.name, "State Machine"]
      .filter((it) => it != null)
      .join(" ");
  }

  /** @internal */
  private diagramText(value: string | null): string | null {
    return value === null || strip(value) === "" ? null : value;
  }

  /** @internal */
  private addState(state: State): void {
    const id = (this.constructor as typeof Builder).stateId(state.name);
    const label = this.labelOf(state, Labels.stateText(state.name));
    this.diagram!.addState({ id, label: this.diagramText(label) });

    this.stateMetadata!.set(id, {
      name: state.name,
      label,
      initial: state.isInitial(),
      final: state.isFinal(),
    });
  }

  /** @internal */
  private async addTransition(
    from: StateName,
    to: StateName,
    event: Event,
    branch: Branch,
  ): Promise<void> {
    const conditions = this.guardConditions(branch);
    const sequence = await this.callbackSequence(this.machine, from, to, event.name, { branch });
    const label = this.labelOf(event, event.name);

    const transition = this.diagram!.addTransition({
      sourceStateId: (this.constructor as typeof Builder).stateId(from),
      targetStateId: (this.constructor as typeof Builder).stateId(to),
      label: this.diagramText(label),
      guard: this.diagramText(Labels.guardExpression(conditions)),
      action: this.diagramText(Labels.actionList(sequence)),
    });

    this.transitionMetadata!.push({
      transition,
      label,
      from,
      to,
      event: event.name,
      conditions,
      callbacks: this.labelsByKind(this.callbacksByKind(sequence)),
      callbackSequence: sequence.map((it) => ({
        kind: it.kind,
        phase: it.phase,
        text: Labels.callbackText(it),
      })),
    });
  }

  /** @internal */
  private labelOf(node: State | Event, name: string): string {
    let humanName: string | null = null;
    if (rtest(this.options.humanNames)) humanName = node.humanName(this.machine.ownerClass);
    return humanName == null ? name : humanName;
  }
}
include(Builder, Introspection);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Builder, null, "StateMachines::Diagram::Builder"]]);
