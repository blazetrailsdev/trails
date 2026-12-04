import { Hash, hashDelete } from "@blazetrails/ruby-compat/hash";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { Warden } from "./namespaces.js";

/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging */
export interface Config {
  /** @noRailsEquivalent PERMANENT */
  failureApp: unknown;
  /** @noRailsEquivalent PERMANENT */
  defaultScope: unknown;
  /** @noRailsEquivalent PERMANENT */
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
    ) as Record<string, unknown>;
    const hash = this.get("defaultStrategies") as Record<string, unknown[]>;
    const scope = (opts.scope != null && opts.scope !== false ? opts.scope : "_all") as string;

    if (strategies.length !== 0) hash[scope] = strategies.flat(Infinity);
    return hash[scope] ?? hash._all ?? [];
  }

  scopeDefaults(scope: string, opts: Record<string, unknown> = {}): Record<string, unknown> {
    const strategies = hashDelete(opts, "strategies");
    if (strategies != null && strategies !== false) {
      this.defaultStrategies(strategies, { scope });
    }

    const scopeDefaults = this.get("scopeDefaults") as Record<string, Record<string, unknown>>;
    if (Object.keys(opts).length === 0) {
      return scopeDefaults[scope] ?? {};
    } else {
      scopeDefaults[scope] ??= {};
      return Object.assign(scopeDefaults[scope], opts);
    }
  }

  strategies(): unknown {
    return Warden.Strategies;
  }

  serializeIntoSession(...args: unknown[]): unknown {
    return Warden.Manager!.serializeIntoSession(...args);
  }

  serializeFromSession(...args: unknown[]): unknown {
    return Warden.Manager!.serializeFromSession(...args);
  }

  /** @internal */
  protected deepDup(key: string, other: Config): void {
    const hash = rbObjDup(other.get(key) as Record<string, unknown>);
    this.set(key, hash);
    for (const [k, v] of Object.entries(hash)) hash[k] = rbObjDup(v);
  }
}
/* eslint-enable @typescript-eslint/no-unsafe-declaration-merging */

Config.hashAccessor("failureApp", "defaultScope", "intercept401");

Warden.Config = Config;
