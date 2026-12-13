import { Nodes, Visitors } from "../namespaces.js";
import { wrap } from "@blazetrails/activesupport";
import { rbObjClone, constSet } from "@blazetrails/ruby-compat/include";
import type { Attribute } from "../attributes/attribute.js";
import type { Table } from "../table.js";
import "../nodes/index.js";
import { Node } from "../nodes/node.js";
import { SQLString } from "../collectors/sql-string.js";
import { ToSql } from "./to-sql.js";
import type { ArelNode } from "../arel.js";

export class SQLite extends ToSql {
  protected override visitArelNodesUpdateStatement(
    o: Nodes.UpdateStatement,
    collector: SQLString,
  ): SQLString {
    collector.retryable = false;
    o = this.prepareUpdateStatement(o);

    collector.append("UPDATE ");

    if (this.hasJoinSources(o)) {
      const relation = o.relation as Nodes.JoinSource;
      collector = this.visit(relation.left, collector);
      this.collectNodesFor(o.values, collector, " SET ");
      collector.append(" FROM ");
      collector = this.injectJoin(relation.right, collector, " ");
    } else {
      collector = this.visit(o.relation, collector);
      this.collectNodesFor(o.values, collector, " SET ");
    }

    this.collectNodesFor(o.wheres, collector, " WHERE ", " AND ");
    this.collectNodesFor(o.orders, collector, " ORDER BY ");
    this.maybeVisit(o.limit, collector);
    return this.maybeVisit(o.comment, collector);
  }

  protected override prepareUpdateStatement<
    T extends Nodes.UpdateStatement | Nodes.DeleteStatement,
  >(o: T): T {
    if (
      o.key &&
      this.hasJoinSources(o) &&
      !this.hasGroupByAndHaving(o) &&
      !this.hasLimitOrOffsetOrOrders(o)
    ) {
      const stmt = rbObjClone(o);
      const relation = rbObjClone(o.relation as Nodes.JoinSource);
      [stmt.relation, stmt.wheres] = [relation, rbObjClone(o.wheres)];
      relation.right = [relation.left as ArelNode, ...relation.right];
      const left = (relation.left as Table).alias("__active_record_update_alias");
      relation.left = left;
      wrap(o.key).forEach((key) => {
        stmt.wheres.push((key as Attribute).eq(left.get((key as Attribute).name as string)));
      });
      return stmt;
    } else {
      return super.prepareUpdateStatement(o);
    }
  }

  protected override visitArelNodesTableAlias(
    o: Nodes.TableAlias,
    collector: SQLString,
  ): SQLString {
    collector = this.visit(o.relation, collector);
    collector.append(" AS ");
    collector.append(this.quoteTableName(o.name));
    return collector;
  }

  protected override visitArelNodesLock(_o: Nodes.Lock, collector: SQLString): SQLString {
    return collector;
  }

  protected override visitArelNodesSelectStatement(
    o: Nodes.SelectStatement,
    collector: SQLString,
  ): SQLString {
    if (o.offset && !o.limit) o.limit = new Nodes.Limit(-1);
    return super.visitArelNodesSelectStatement(o, collector);
  }

  protected override visitArelNodesIsNotDistinctFrom(
    o: Nodes.IsNotDistinctFrom,
    collector: SQLString,
  ): SQLString {
    this.visit(o.left, collector);
    collector.append(" IS ");
    this.visit(o.right, collector);
    return collector;
  }

  protected override visitArelNodesIsDistinctFrom(
    o: Nodes.IsDistinctFrom,
    collector: SQLString,
  ): SQLString {
    this.visit(o.left, collector);
    collector.append(" IS NOT ");
    this.visit(o.right, collector);
    return collector;
  }

  protected override infixValueWithParen(
    o: Node & { left: ArelNode; right: ArelNode },
    collector: SQLString,
    value: string,
    suppressParens = false,
  ): SQLString {
    const sameClass = (child: ArelNode): child is typeof o =>
      Object.getPrototypeOf(child) === Object.getPrototypeOf(o);

    if (!suppressParens) collector.append("( ");
    const left = this.unwrapGrouping(o.left);
    if (sameClass(left)) {
      this.infixValueWithParen(left, collector, value, true);
    } else {
      this.groupingParentheses(left, collector, false);
    }
    collector.append(value);
    const right = this.unwrapGrouping(o.right);
    if (sameClass(right)) {
      this.infixValueWithParen(right, collector, value, true);
    } else {
      this.groupingParentheses(right, collector, false);
    }
    if (!suppressParens) collector.append(" )");
    return collector;
  }

  private unwrapGrouping(node: ArelNode): ArelNode {
    if (node instanceof Nodes.Grouping && node.expr && typeof node.expr === "object") {
      return node.expr as ArelNode;
    }
    return node;
  }
}

constSet(Visitors, "SQLite", SQLite);
