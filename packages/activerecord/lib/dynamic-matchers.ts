import { camelize, underscore } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import { ActiveRecord } from "./namespaces.js";

interface DynamicMatchersHost {
  name: string;
  columnsHash(): Record<string, unknown>;
  attributeAliases: Record<string, string>;
  reflectOnAggregation(aggregation: string): unknown;
}

export function respondToMissing(this: DynamicMatchersHost, name: string, _: boolean): boolean {
  if ((this as unknown) === ActiveRecord.Base) {
    return false;
  } else {
    const match = Method.match(name);
    return (match !== null && match !== false && match.isValid(this, name)) || false;
  }
}

export function methodMissing(
  this: DynamicMatchersHost,
  name: string,
  ...args: unknown[]
): unknown {
  const match = Method.match(name);

  if (match !== null && match !== false && match.isValid(this, name)) {
    match.define(this, name);
    return rbFSend(this, name, ...args);
  } else {
    throw new NoMethodError(`undefined method '${name}' for class ${this.name}`);
  }
}

export const DynamicMatchers = { respondToMissing, methodMissing };

export class Method {
  declare static pattern: RegExp;
  declare static finder: () => string;

  static match(name: string): typeof FindBy | typeof FindByBang | false | null {
    return FindBy.isMatch(name) || FindByBang.isMatch(name);
  }

  static isValid(model: DynamicMatchersHost, name: string): boolean {
    return this.attributeNames(model, name).every(
      (name) =>
        model.columnsHash()[name] != null ||
        model.reflectOnAggregation(camelize(name, false)) != null,
    );
  }

  static define(model: DynamicMatchersHost, name: string): void {
    const arity = this.attributeNames(model, name).length;
    Object.defineProperty(model, name, {
      value: new Function(
        "ArgumentError",
        `return function (${this.signature(model, name)}) {
          if (arguments.length !== ${arity}) {
            throw new ArgumentError(
              "wrong number of arguments (given " + arguments.length + ", expected ${arity})",
            );
          }
          return this.${this.body(model, name)};
        };`,
      )(ArgumentError),
      writable: true,
      configurable: true,
    });
  }

  /** @internal */
  protected static makePattern(prefix: string, suffix: string): RegExp {
    return new RegExp(`^${prefix}([_a-zA-Z]\\w*)${suffix || "(?<!Bang)"}$`);
  }

  /** @internal */
  private static attributeNames(model: DynamicMatchersHost, name: string): string[] {
    const attributeNames = underscore(name.match(this.pattern)![1]).split("_and_");
    return attributeNames.map((name) => model.attributeAliases[name] || name);
  }

  /** @internal */
  private static body(model: DynamicMatchersHost, methodName: string): string {
    return `${this.finder()}(${this.attributesHash(model, methodName)})`;
  }

  /** @internal */
  private static signature(model: DynamicMatchersHost, methodName: string): string {
    return this.attributeNames(model, methodName)
      .map((name) => `_${name}`)
      .join(", ");
  }

  /** @internal */
  private static attributesHash(model: DynamicMatchersHost, methodName: string): string {
    return (
      "{" +
      this.attributeNames(model, methodName)
        .map((name) => `${name}: _${name}`)
        .join(",") +
      "}"
    );
  }
}

export class FindBy extends Method {
  static override pattern = this.makePattern("findBy", "");

  static isMatch(name: string): typeof FindBy | false {
    return this.pattern.test(name) && this;
  }

  static override finder = (): string => "findBy";
}

export class FindByBang extends Method {
  static override pattern = this.makePattern("findBy", "Bang");

  static isMatch(name: string): typeof FindByBang | false {
    return this.pattern.test(name) && this;
  }

  static override finder = (): string => "findByBang";
}
