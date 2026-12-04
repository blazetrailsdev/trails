import { hashClear } from "@blazetrails/ruby-compat/hash";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { rbModAncestors } from "@blazetrails/ruby-compat/include";
import { rbInspect, rbModMethodDefined, rbModName } from "@blazetrails/ruby-compat/object";
import { Warden } from "./namespaces.js";
import type { Base } from "./strategies/base.js";

type StrategyClass = abstract new (...args: never[]) => object;
type Block = (this: StrategyClass, strategy: StrategyClass) => unknown;

interface StrategiesModule {
  Base?: typeof Base;
  /** @internal */
  _strategiesMemo?: Record<string, StrategyClass>;
  add(label: string, strategy?: StrategyClass | null, block?: Block): StrategyClass;
  update(label: string, block?: Block): StrategyClass;
  aref(label: string): StrategyClass | null;
  clearBang(): void;
  _strategies(): Record<string, StrategyClass>;
}

export const Strategies: StrategiesModule = {
  add(label, strategy = null, block) {
    strategy ??= class extends (this.Base!) {};
    if (block) block.call(strategy, strategy);

    if (!rbModMethodDefined(strategy, "authenticateBang")) {
      throw new NoMethodError(`authenticate! is not declared in the ${rbInspect(label)} strategy`);
    }

    const base = this.Base!;
    if (!rbModAncestors(strategy).includes(base)) {
      throw new RuntimeError(`${rbInspect(label)} is not a ${rbModName(base)}`);
    }

    return (this._strategies()[label] = strategy);
  },

  update(label, block) {
    const strategy = this._strategies()[label];
    if (strategy == null) throw new RuntimeError(`Unknown strategy ${rbInspect(label)}`);
    return this.add(label, strategy, block);
  },

  aref(label) {
    return this._strategies()[label] ?? null;
  },

  clearBang() {
    hashClear(this._strategies());
  },

  _strategies() {
    return (this._strategiesMemo ??= {});
  },
};

Warden.Strategies = Strategies;
