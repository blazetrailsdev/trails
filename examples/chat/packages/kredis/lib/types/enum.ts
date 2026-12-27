import { isIn, presenceIn, upcaseFirst } from "@blazetrails/activesupport";
import type { Redis } from "@blazetrails/redis";
import { prepend, rbClassNewInstance } from "@blazetrails/ruby-compat/include";
import { rbInspect, rtest } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { DefaultValues, type DefaultValuesMethods } from "../default-values.js";
import type { Proxy } from "./proxy.js";
import { Proxying } from "./proxying.js";

export class InvalidDefault extends StandardError {}

/** @noRailsEquivalent PERMANENT */
export type EnumPredicates<V extends string | number> = {
  [K in V as `is${Capitalize<`${K}`>}`]: () => Promise<boolean>;
} & { [K in V as `${K}Bang`]: () => Promise<unknown> };

export interface Enum extends DefaultValuesMethods, Pick<Proxy, "set" | "get" | "del" | "multi"> {}

export class Enum extends Proxying {
  static readonly InvalidDefault = InvalidDefault;

  static {
    prepend(this, DefaultValues);

    this.proxying("set", "get", "del", "isExists", "multi");
  }

  declare values: unknown[];

  protected constructor(...args: [redis: Redis, key: string, options?: object]) {
    super(...args);
    this.definePredicatesForValues();
  }

  /** @inlinedFrom Kredis::DefaultValues#initialize kredis/v1.8.0/lib/kredis/default_values.rb:25-35 */
  static async new<T extends Enum>(
    this: { prototype: T },
    redis: Redis,
    key: string,
    options: object = {},
  ): Promise<T> {
    const type = rbClassNewInstance(this, redis, key, options);

    if (rtest(await type.default)) {
      await type.watch(async () => {
        if (!(await type.isExists())) await type.setDefault();

        await type.unwatch();
      });
    }

    return type;
  }

  async setValue(value: unknown): Promise<unknown> {
    const validatedChoice = presenceIn(value, this.values);
    if (rtest(validatedChoice)) return this.set(validatedChoice);
    return null;
  }

  value(): Promise<string | null> {
    return this.get();
  }

  reset(): Promise<unknown[] | null> {
    return this.multi(async () => {
      await this.del();
      await this.setDefault();
    });
  }

  /** @internal */
  definePredicatesForValues(): void {
    for (const definedValue of this.values) {
      Object.defineProperty(this, `is${upcaseFirst(`${definedValue}`)}`, {
        value: async () => (await this.value()) === definedValue,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(this, `${definedValue}Bang`, {
        value: () => this.setValue(definedValue),
        configurable: true,
        writable: true,
      });
    }
  }

  /** @internal */
  async setDefault(): Promise<unknown> {
    const default_ = await this.default;
    if (isIn(default_, this.values) || default_ == null) {
      return this.set(default_);
    } else {
      throw new InvalidDefault(
        `Default value ${rbInspect(default_)} for ${this.key} is not a valid option (Valid values: ${this.values.join(", ")})`,
      );
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Enum, null, "Kredis::Types::Enum"],
  [() => InvalidDefault, null, "Kredis::Types::Enum::InvalidDefault"],
]);
