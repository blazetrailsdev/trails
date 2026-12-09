import { Nodes } from "../namespaces.js";
import { constSet } from "@blazetrails/ruby-compat/include";
import { include, rbEqual, rbHash } from "@blazetrails/activesupport";
import type { NodeOrValue } from "./binary.js";
import { NodeExpression } from "./node-expression.js";
import { SqlLiteral } from "./sql-literal.js";
import { WindowPredications, type WindowPredicationsModule } from "../window-predications.js";
import { FilterPredications, type FilterPredicationsModule } from "../filter-predications.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class Function extends NodeExpression {
  expressions: NodeOrValue[] | NodeOrValue;
  /** @noRailsEquivalent CONVERGEABLE converge-rails-8-1-flip-skips */
  alias: SqlLiteral | null;
  distinct: boolean | null;
  constructor(expr: NodeOrValue[] | NodeOrValue, aliaz: string | SqlLiteral | null = null) {
    super();
    this.expressions = expr;
    this.alias = aliaz == null ? null : new SqlLiteral(aliaz);
    this.distinct = false;
  }

  hash(): number {
    return rbHash([this.expressions, this.alias, this.distinct]);
  }

  eql(other: unknown): boolean {
    return (
      other instanceof Function &&
      this.constructor === other.constructor &&
      rbEqual(this.expressions, other.expressions) &&
      rbEqual(this.alias, other.alias) &&
      rbEqual(this.distinct, other.distinct)
    );
  }

  as(aliaz: string): this {
    this.alias = new SqlLiteral(aliaz);
    return this;
  }
}

export class Sum extends Function {}

export class Exists extends Function {}

export class Max extends Function {}
export class Min extends Function {}
export class Avg extends Function {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface Function extends WindowPredicationsModule, FilterPredicationsModule {}

include(Function, WindowPredications);
include(Function, FilterPredications);

constSet(Nodes, "Function", Function);
constSet(Nodes, "Exists", Exists);
constSet(Nodes, "Sum", Sum);
constSet(Nodes, "Max", Max);
constSet(Nodes, "Min", Min);
constSet(Nodes, "Avg", Avg);
