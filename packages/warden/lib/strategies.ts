import { hashClear } from "@blazetrails/ruby-compat/hash";
import { classModule, rbModAncestors } from "@blazetrails/ruby-compat/include";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbInspect, rbModMethodDefined, rbModName } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Warden } from "./namespaces.js";
import type { Base } from "./strategies/base.js";

type StrategyClass = abstract new (...args: never[]) => object;
type Block = (this: StrategyClass, strategy: StrategyClass) => unknown;

export class Strategies {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  declare static Base: typeof Base;
  static #strategies: Record<string, typeof Base> | undefined;

  static add(label: string, strategy: StrategyClass | null = null, block?: Block): typeof Base {
    strategy ??= class extends this.Base {};
    if (block) block.call(strategy, strategy);

    if (!rbModMethodDefined(strategy, "authenticateBang")) {
      throw new NoMethodError(`authenticate! is not declared in the ${rbInspect(label)} strategy`);
    }

    const base = this.Base;
    if (!rbModAncestors(strategy).includes(base)) {
      throw new RuntimeError(`${rbInspect(label)} is not a ${rbModName(base)}`);
    }

    return (this._strategies()[label] = strategy as typeof Base);
  }

  static update(label: string, block?: Block): typeof Base {
    const strategy = this._strategies()[label];
    if (strategy == null) throw new RuntimeError(`Unknown strategy ${rbInspect(label)}`);
    return this.add(label, strategy, block);
  }

  static get(label: string): typeof Base | null {
    return this._strategies()[label] ?? null;
  }

  static clearBang(): Record<string, typeof Base> {
    return hashClear(this._strategies());
  }

  /** @internal */
  static _strategies(): Record<string, typeof Base> {
    return (Strategies.#strategies ??= {});
  }
}

Warden.Strategies = Strategies;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Strategies, null, "Warden::Strategies"]]);
