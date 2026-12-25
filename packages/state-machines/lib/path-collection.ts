import type { Machine } from "./machine.js";
import type { StateName } from "./namespaces.js";
import { OptionsValidator } from "./options-validator.js";
import { Path } from "./path.js";

/** @noRailsEquivalent PERMANENT */
export interface PathRequirements {
  from?: StateName;
  to?: StateName;
  deep?: boolean;
  guard?: boolean;
}

export class PathCollection extends Array<Path> {
  /** @noRailsEquivalent PERMANENT */
  static override get [Symbol.species](): ArrayConstructor {
    return Array;
  }

  readonly object: object;
  readonly machine: Machine;
  readonly fromName: StateName;
  readonly toName: StateName;
  private _guard: boolean | undefined;
  private _deep: boolean;

  /** @missingRailsCall walk — PERMANENT */
  protected constructor(object: object, machine: Machine, options: PathRequirements = {}) {
    super();
    options = { deep: false, from: machine.states.matchBang(object).name, ...options };
    OptionsValidator.assertValidKeysBang(options, "from", "to", "deep", "guard");

    this.object = object;
    this.machine = machine;
    this.fromName = machine.states.fetch(options.from!).name;
    this.toName = options.to != null ? machine.states.fetch(options.to).name : null;
    this._guard = options.guard;
    this._deep = options.deep!;
  }

  /** @noRailsEquivalent PERMANENT */
  static async new(
    object: object,
    machine: Machine,
    options: PathRequirements = {},
  ): Promise<PathCollection> {
    const paths = new this(object, machine, options);
    for (const path of await paths.initialPaths()) await paths.walk(path);
    return paths;
  }

  get fromStates(): StateName[] {
    return [...new Set(this.flatMap((path) => path.fromStates))];
  }

  get toStates(): StateName[] {
    return [...new Set(this.flatMap((path) => path.toStates))];
  }

  get events(): string[] {
    return [...new Set(this.flatMap((path) => path.events))];
  }

  /** @internal */
  private async initialPaths(): Promise<Path[]> {
    const transitions = await this.machine.events.transitionsFor(this.object, {
      from: this.fromName,
      guard: this._guard,
    });
    return transitions.map((transition) => {
      const path = new Path(this.object, this.machine, { target: this.toName, guard: this._guard });
      path.push(transition);
      return path;
    });
  }

  /** @internal */
  private async walk(path: Path): Promise<void> {
    const complete = await path.isComplete();
    if (complete) this.push(path);
    if (!(this.toName !== null && complete && !this._deep)) {
      await path.walk((nextPath) => this.walk(nextPath));
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => PathCollection, null, "StateMachines::PathCollection"]]);
