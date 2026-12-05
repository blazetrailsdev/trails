import { Hash, hashAref, hashAset, hashDelete } from "@blazetrails/ruby-compat/hash";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { Manager } from "./manager.js";
import { Warden } from "./namespaces.js";

/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging */
export interface Config {
  failureApp: unknown;
  defaultScope: unknown;
  intercept401: unknown;
}

export class Config extends Hash<string, unknown> {
  static hashAccessor(...names: string[]): void {
    for (const name of names) {
      Object.defineProperty(this.prototype, name, {
        get(this: Config) {
          return this.get(name);
        },
        set(this: Config, value: unknown) {
          this.set(name, value);
        },
        configurable: true,
      });
    }
  }

  static {
    this.hashAccessor("failureApp", "defaultScope", "intercept401");
  }

  constructor(other: Record<string, unknown> | Map<string, unknown> = {}) {
    super();
    this.mergeBang(other);
    const defaultScope = this.get("defaultScope");
    if (defaultScope == null || defaultScope === false) this.set("defaultScope", "default");
    const scopeDefaults = this.get("scopeDefaults");
    if (scopeDefaults == null || scopeDefaults === false) this.set("scopeDefaults", {});
    const defaultStrategies = this.get("defaultStrategies");
    if (defaultStrategies == null || defaultStrategies === false) {
      this.set("defaultStrategies", {});
    }
    if (!this.isKey("intercept401")) this.set("intercept401", true);
  }

  override initializeCopy(other: Config): this {
    super.initializeCopy(other);
    this.deepDup("scopeDefaults", other);
    this.deepDup("defaultStrategies", other);
    return this;
  }

  silenceMissingStrategiesBang(): boolean {
    this.set("silenceMissingStrategies", true);
    return true;
  }

  isSilenceMissingStrategies(): boolean {
    const value = this.get("silenceMissingStrategies");
    return value != null && value !== false;
  }

  defaultStrategies(...strategies: unknown[]): unknown[] {
    const last = strategies.at(-1);
    const opts = (
      last != null && typeof last === "object" && !Array.isArray(last) ? strategies.pop() : {}
    ) as object;
    const hash = this.get("defaultStrategies") as object;
    const optsScope = hashAref(opts, "scope");
    const scope = optsScope != null && optsScope !== false ? optsScope : "_all";

    if (strategies.length !== 0) hashAset(hash, scope, strategies.flat(Infinity));
    return (hashAref(hash, scope) ?? hashAref(hash, "_all") ?? []) as unknown[];
  }

  scopeDefaults(scope: string, opts: Record<string, unknown> = {}): Record<string, unknown> {
    const strategies = hashDelete(opts, "strategies");
    if (strategies != null && strategies !== false) {
      this.defaultStrategies(strategies, { scope });
    }

    const scopeDefaults = this.get("scopeDefaults") as object;
    if (isEmpty(opts)) {
      return (hashAref(scopeDefaults, scope) ?? {}) as Record<string, unknown>;
    } else {
      if (hashAref(scopeDefaults, scope) == null) hashAset(scopeDefaults, scope, {});
      return Object.assign(hashAref(scopeDefaults, scope) as Record<string, unknown>, opts);
    }
  }

  strategies(): unknown {
    return Warden.Strategies;
  }

  serializeIntoSession(...args: Parameters<typeof Manager.serializeIntoSession>): unknown {
    return Manager.serializeIntoSession(...args);
  }

  serializeFromSession(...args: Parameters<typeof Manager.serializeFromSession>): unknown {
    return Manager.serializeFromSession(...args);
  }

  /** @internal */
  protected deepDup(key: string, other: Config): void {
    const hash = rbObjDup(other.get(key) as Record<string, unknown>);
    this.set(key, hash);
    for (const [k, v] of Object.entries(hash)) hash[k] = rbObjDup(v);
  }
}
/* eslint-enable @typescript-eslint/no-unsafe-declaration-merging */

Warden.Config = Config;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Config, null, "Warden::Config"]]);
