import { ARRAY_METHOD_TABLE } from "@blazetrails/ruby-compat/array";
import { classModule, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Expression } from "../expression.js";
import { All } from "../expressions/all.js";
import { Any } from "../expressions/any.js";
import type { Constant } from "./constant.js";

const difference = ARRAY_METHOD_TABLE.difference as <T>(self: T[], other: T[]) => T[];

export class Builder {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  build(object: unknown): Expression | Constant {
    return TopLevel.Flipper!.Expression.build(object);
  }

  add(...expressions: unknown[]): Expression {
    const { name, args } = this as unknown as Expression;
    return this.isGroup()
      ? (this.build({ [name]: [...args, ...expressions.flat(Infinity)] }) as Expression)
      : this.any().add(...expressions);
  }

  remove(...expressions: unknown[]): Expression {
    const { name, args } = this as unknown as Expression;
    return this.isGroup()
      ? (this.build({
          [name]: difference(args as unknown[], expressions.flat(Infinity)),
        }) as Expression)
      : this.any().remove(...expressions);
  }

  any(): Expression {
    return (this.isAny() ? this : this.build({ Any: [this] })) as Expression;
  }

  all(): Expression {
    return (this.isAll() ? this : this.build({ All: [this] })) as Expression;
  }

  equal(object: unknown): Expression {
    return this.build({ Equal: [this, object] }) as Expression;
  }
  declare eq: Builder["equal"];

  notEqual(object: unknown): Expression {
    return this.build({ NotEqual: [this, object] }) as Expression;
  }
  declare neq: Builder["notEqual"];

  greaterThan(object: unknown): Expression {
    return this.build({ GreaterThan: [this, object] }) as Expression;
  }
  declare gt: Builder["greaterThan"];

  greaterThanOrEqualTo(object: unknown): Expression {
    return this.build({ GreaterThanOrEqualTo: [this, object] }) as Expression;
  }
  declare gte: Builder["greaterThanOrEqualTo"];
  declare greaterThanOrEqual: Builder["greaterThanOrEqualTo"];

  lessThan(object: unknown): Expression {
    return this.build({ LessThan: [this, object] }) as Expression;
  }
  declare lt: Builder["lessThan"];

  lessThanOrEqualTo(object: unknown): Expression {
    return this.build({ LessThanOrEqualTo: [this, object] }) as Expression;
  }
  declare lte: Builder["lessThanOrEqualTo"];
  declare lessThanOrEqual: Builder["lessThanOrEqualTo"];

  percentageOfActors(object: unknown): Expression {
    return this.build({ PercentageOfActors: [this, this.build(object)] }) as Expression;
  }

  isAny(): boolean {
    return (
      rbObjIsKindOf(this, TopLevel.Flipper!.Expression) &&
      (this as unknown as Expression).function === Any
    );
  }

  isAll(): boolean {
    return (
      rbObjIsKindOf(this, TopLevel.Flipper!.Expression) &&
      (this as unknown as Expression).function === All
    );
  }

  isGroup(): boolean {
    return this.isAny() || this.isAll();
  }
}

Builder.prototype.eq = Builder.prototype.equal;
Builder.prototype.neq = Builder.prototype.notEqual;
Builder.prototype.gt = Builder.prototype.greaterThan;
Builder.prototype.gte = Builder.prototype.greaterThanOrEqualTo;
Builder.prototype.greaterThanOrEqual = Builder.prototype.greaterThanOrEqualTo;
Builder.prototype.lt = Builder.prototype.lessThan;
Builder.prototype.lte = Builder.prototype.lessThanOrEqualTo;
Builder.prototype.lessThanOrEqual = Builder.prototype.lessThanOrEqualTo;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Builder, null, "Flipper::Expression::Builder"]]);
