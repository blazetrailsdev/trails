import type { Machine } from "./machine.js";
import type { StateName } from "./namespaces.js";
import { OptionsValidator } from "./options-validator.js";
import type { Transition } from "./transition.js";

/** @noRailsEquivalent PERMANENT */
export interface PathOptions {
  target?: StateName;
  guard?: boolean;
}

export class Path extends Array<Transition> {
  /** @noRailsEquivalent PERMANENT */
  static override get [Symbol.species](): ArrayConstructor {
    return Array;
  }

  readonly object: object;
  readonly machine: Machine;
  private _target: StateName;
  private _guard: boolean | undefined;
  private _transitions: Transition[] | null = null;

  constructor(object: object, machine: Machine, options: PathOptions = {}) {
    super();
    OptionsValidator.assertValidKeysBang(options, "target", "guard");

    this.object = object;
    this.machine = machine;
    this._target = options.target ?? null;
    this._guard = options.guard;
  }

  dup(): Path {
    const path = new Path(this.object, this.machine, { target: this._target, guard: this._guard });
    path.push(...this);
    return path;
  }

  get fromName(): StateName {
    return this[0]?.fromName ?? null;
  }

  get fromStates(): StateName[] {
    return [...new Set(this.map((transition) => transition.fromName))];
  }

  get toName(): StateName {
    return this.at(-1)?.toName ?? null;
  }

  get toStates(): StateName[] {
    return [...new Set(this.map((transition) => transition.toName))];
  }

  get events(): string[] {
    return [...new Set(this.map((transition) => transition.event))];
  }

  async walk(block: (path: Path) => unknown): Promise<void> {
    for (const transition of await this.transitions()) {
      const path = this.dup();
      path.push(transition);
      await block(path);
    }
  }

  async isComplete(): Promise<boolean> {
    if (this.length === 0) return false;
    return this._target !== null
      ? this.toName === this._target
      : (await this.transitions()).length === 0;
  }

  /** @internal */
  private timesWalkedTo(state: StateName): number {
    return this.filter((transition) => transition.toName === state).length;
  }

  /** @internal */
  private isRecentlyWalked(transition: Transition): boolean {
    let transitions: Transition[] = [...this];
    if (this._target !== null && this._target !== this.toName) {
      const index = this.findIndex((t) => t.toName === this._target);
      if (index !== -1) transitions = transitions.slice(index + 1);
    }
    return transitions.some((other) => other.equals(transition));
  }

  /** @internal */
  private canWalkTo(transition: Transition): boolean {
    return (
      !this.isRecentlyWalked(transition) &&
      (this._target === null || this.timesWalkedTo(this._target) < 2)
    );
  }

  /** @internal */
  private async transitions(): Promise<Transition[]> {
    return (this._transitions ??=
      this.length === 0
        ? []
        : (
            await this.machine.events.transitionsFor(this.object, {
              from: this.toName,
              guard: this._guard,
            })
          ).filter((transition) => this.canWalkTo(transition)));
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Path, null, "StateMachines::Path"]]);
