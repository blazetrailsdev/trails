import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { keys } from "@blazetrails/ruby-compat/hash";
import { include, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbCheckArity, rbObjMethod } from "@blazetrails/ruby-compat/method";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import {
  isPlainHash,
  rbCNumeric,
  rbCString,
  rbInspect,
  rbObjAsString,
  rtest,
  TopLevel,
} from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import { stringValue } from "@blazetrails/ruby-compat/string/support";
import { Struct } from "@blazetrails/ruby-compat/struct";
import { constGet, rbModConstants } from "@blazetrails/ruby-compat/variable";
import { Builder } from "./expression/builder.js";
import { Constant } from "./expression/constant.js";

interface ExpressionFunction {
  call(...args: unknown[]): unknown;
}

export class UnknownFunction extends NameError {}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Expression extends Builder {}

export class Expression {
  /** @internal */
  static PruneResult = class PruneResult extends Struct.new<
    "expression" | "constantValue",
    { expression: Expression | Constant | null; constantValue: boolean | null }
  >("expression", "constantValue", { keywordInit: true }) {};

  static readonly UnknownFunction: typeof UnknownFunction = UnknownFunction;
  static readonly Builder: typeof Builder = Builder;
  static readonly Constant: typeof Constant = Constant;

  static build(object: unknown): Expression | Constant {
    if (rbObjIsKindOf(object, this) || object instanceof Constant) {
      return object as Expression | Constant;
    }

    if (isPlainHash(object) || object instanceof Map) {
      const name = keys(object)[0] ?? null;
      let args: unknown = [...(object instanceof Map ? object.values() : Object.values(object))][0];
      if (!rtest(name)) {
        throw new ArgumentError(`${rbInspect(object)} cannot be converted into an expression`);
      }

      if (isPlainHash(args) || args instanceof Map) args = [args];

      return new this(
        name,
        rbFArray(args).map((o) => this.build(o)),
      );
    } else if (
      rbObjIsKindOf(object, rbCString) ||
      rbObjIsKindOf(object, rbCNumeric) ||
      typeof object === "boolean"
    ) {
      return new Constant(object);
    } else if (typeof object === "symbol") {
      return new Constant(rbObjAsString(object));
    } else {
      throw new ArgumentError(`${rbInspect(object)} cannot be converted into an expression`);
    }
  }

  readonly name: string;
  readonly function: ExpressionFunction;
  readonly args: readonly (Expression | Constant)[];

  /** @internal */
  private constructor(name: unknown, args: readonly (Expression | Constant)[] = []) {
    this.name = stringValue(rbObjAsString(name));
    const functionName = this.name;
    const { Expressions } = TopLevel.Flipper!;
    if (!rbModConstants(Expressions, false).includes(functionName)) {
      throw new UnknownFunction(
        `uninitialized constant Flipper::Expressions::${this.name}`,
        functionName,
      );
    }
    this.function = constGet(Expressions, functionName, false) as ExpressionFunction;
    this.args = args;
  }

  /**
   * @missingRailsCall map — PERMANENT
   * @inventedArm rbCheckArity — PERMANENT
   */
  async evaluate(context: object = {}): Promise<unknown> {
    const args: unknown[] = [];
    if (this.isCallWithContext()) {
      for (const arg of this.args) args.push(await arg.evaluate(context));
      rbCheckArity(this.function.call, args.length, true);
      return this.function.call(...args, { context });
    } else {
      for (const arg of this.args) args.push(await arg.evaluate(context));
      return this.function.call(...args);
    }
  }

  eql(other: unknown): boolean {
    return (
      rbObjIsKindOf(other, this.constructor) &&
      this.function === (other as Expression).function &&
      rbEqual(this.args, (other as Expression).args)
    );
  }
  declare equals: Expression["eql"];

  hash(): number {
    return rbHash([this.constructor, this.function, this.args]);
  }

  isEmptyGroups(): boolean {
    if (this.isGroup() && this.args.length === 0) return true;

    return this.args.some((arg) => arg instanceof Expression && arg.isEmptyGroups());
  }

  pruneEmptyGroups(): Expression | Constant | null {
    return this.pruneEmptyGroupsWithIdentity().expression;
  }

  isAlwaysTrue(): boolean {
    return this.constantGroupValue() === true;
  }

  get value(): Record<string, unknown[]> {
    return {
      [this.name]: this.args.map((arg) => arg.value),
    };
  }

  /** @internal */
  protected pruneEmptyGroupsWithIdentity(): InstanceType<typeof Expression.PruneResult> {
    if (!this.isGroup()) return new Expression.PruneResult({ expression: this });
    if (this.args.length === 0) return new Expression.PruneResult({ constantValue: this.isAll() });

    const prunedArgs = this.args.map((arg) => {
      if (arg instanceof Expression) {
        return arg.pruneEmptyGroupsWithIdentity();
      } else {
        return new Expression.PruneResult({ expression: arg });
      }
    });

    const kept = prunedArgs
      .map((result) => {
        if (result.constantValue === false) {
          if (this.isAll()) return result.expression ?? this.build({ Any: [] });
        } else if (result.constantValue == null) {
          return result.expression;
        }
        return null;
      })
      .filter((result) => result != null);

    if (kept.length === 0) {
      return new Expression.PruneResult({ constantValue: this.constantGroupValue() });
    }

    const pruned = this.build({ [this.name]: kept }) as Expression;
    return new Expression.PruneResult({
      expression: pruned,
      constantValue: pruned.constantGroupValue(),
    });
  }

  /** @internal */
  protected constantGroupValue(): boolean | null {
    if (!this.isGroup()) return null;
    if (this.args.length === 0) return this.isAll();

    const values = this.args.map((arg) =>
      arg instanceof Expression ? arg.constantGroupValue() : null,
    );

    if (this.isAll()) {
      if (values.includes(false)) return false;
      if (values.every((value) => value === true)) return true;
    } else {
      if (values.includes(true)) return true;
      if (values.every((value) => value === false)) return false;
    }

    return null;
  }

  /** @internal */
  private isCallWithContext(): boolean {
    return rbObjMethod(this.function, "call")
      .parameters()
      .some(([type, name]) => name === ":context" && [":key", ":keyreq"].includes(type));
  }
}

Expression.prototype.equals = Expression.prototype.eql;
include(Expression, Builder);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Expression, null, "Flipper::Expression"],
  [() => Expression, "PruneResult", "Flipper::Expression::PruneResult"],
  [() => UnknownFunction, null, "Flipper::Expression::UnknownFunction"],
]);
