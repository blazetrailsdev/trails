import { Nodes, Visitors } from "../namespaces.js";
import { wrap } from "@blazetrails/activesupport";
import { rbObjClone, constSet } from "@blazetrails/ruby-compat/include";
import type { Attribute } from "../attributes/attribute.js";
import type { Table } from "../table.js";
import type { ArelNode } from "../arel.js";
import "../nodes/index.js";
import { SQLString } from "../collectors/sql-string.js";
import { ToSql } from "./to-sql.js";

const BIND_BLOCK: (index: number) => string = (i: number) => `$${i}`;

export class PostgreSQL extends ToSql {
  protected override visitArelNodesUpdateStatement(
    o: Nodes.UpdateStatement,
    collector: SQLString,
  ): SQLString {
    collector.retryable = false;
    o = this.prepareUpdateStatement(o);

    collector.append("UPDATE ");

    if (this.hasJoinSources(o)) {
      collector = this.visit((o.relation as Nodes.JoinSource).left, collector);
      this.collectNodesFor(o.values, collector, " SET ");
      collector.append(" FROM ");
      collector = this.injectJoin((o.relation as Nodes.JoinSource).right, collector, " ");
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
      [stmt.relation, stmt.wheres] = [rbObjClone(o.relation), rbObjClone(o.wheres)];
      (stmt.relation as Nodes.JoinSource).right = [
        (stmt.relation as Nodes.JoinSource).left as ArelNode,
        ...(stmt.relation as Nodes.JoinSource).right,
      ];
      (stmt.relation as Nodes.JoinSource).left = (
        (stmt.relation as Nodes.JoinSource).left as Table
      ).alias("__active_record_update_alias");
      (wrap(o.key) as Attribute[]).forEach((key) => {
        stmt.wheres.push(
          key.eq(
            ((stmt.relation as Nodes.JoinSource).left as Nodes.TableAlias).get(key.name as string),
          ),
        );
      });
      return stmt;
    } else {
      return super.prepareUpdateStatement(o);
    }
  }

  protected override visitArelNodesMatches(o: Nodes.Matches, collector: SQLString): SQLString {
    const op = o.caseSensitive ? " LIKE " : " ILIKE ";
    collector = this.infixValue(o, collector, op);
    if (o.escape) {
      collector.append(" ESCAPE ");
      return this.visit(o.escape, collector);
    } else {
      return collector;
    }
  }

  protected override visitArelNodesDoesNotMatch(
    o: Nodes.DoesNotMatch,
    collector: SQLString,
  ): SQLString {
    const op = o.caseSensitive ? " NOT LIKE " : " NOT ILIKE ";
    collector = this.infixValue(o, collector, op);
    if (o.escape) {
      collector.append(" ESCAPE ");
      return this.visit(o.escape, collector);
    } else {
      return collector;
    }
  }

  protected override visitArelNodesRegexp(o: Nodes.Regexp, collector: SQLString): SQLString {
    const op = o.caseSensitive ? " ~ " : " ~* ";
    return this.infixValue(o, collector, op);
  }

  protected override visitArelNodesNotRegexp(o: Nodes.NotRegexp, collector: SQLString): SQLString {
    const op = o.caseSensitive ? " !~ " : " !~* ";
    return this.infixValue(o, collector, op);
  }

  protected override visitArelNodesDistinctOn(
    o: Nodes.DistinctOn,
    collector: SQLString,
  ): SQLString {
    collector.append("DISTINCT ON ( ");
    this.visit(o.expr, collector);
    collector.append(" )");
    return collector;
  }

  protected visitArelNodesGroupingElement(
    o: Nodes.GroupingElement,
    collector: SQLString,
  ): SQLString {
    collector.append("( ");
    this.visit(o.expr, collector);
    collector.append(" )");
    return collector;
  }

  protected visitArelNodesCube(o: Nodes.Cube, collector: SQLString): SQLString {
    collector.append("CUBE");
    return this.groupingArrayOrGroupingElement(o, collector);
  }

  protected visitArelNodesRollUp(o: Nodes.RollUp, collector: SQLString): SQLString {
    collector.append("ROLLUP");
    return this.groupingArrayOrGroupingElement(o, collector);
  }

  protected visitArelNodesGroupingSet(o: Nodes.GroupingSet, collector: SQLString): SQLString {
    collector.append("GROUPING SETS");
    return this.groupingArrayOrGroupingElement(o, collector);
  }

  protected visitArelNodesLateral(o: Nodes.Lateral, collector: SQLString): SQLString {
    collector.append("LATERAL ");
    return this.groupingParentheses(o.expr, collector);
  }

  protected override visitArelNodesInnerJoin(o: Nodes.InnerJoin, collector: SQLString): SQLString {
    if (o.right) return super.visitArelNodesInnerJoin(o, collector);
    collector.append("CROSS JOIN ");
    return this.visit(o.left, collector);
  }

  protected override visitArelNodesIsNotDistinctFrom(
    o: Nodes.IsNotDistinctFrom,
    collector: SQLString,
  ): SQLString {
    this.visit(o.left, collector);
    collector.append(" IS NOT DISTINCT FROM ");
    this.visit(o.right, collector);
    return collector;
  }

  protected override visitArelNodesIsDistinctFrom(
    o: Nodes.IsDistinctFrom,
    collector: SQLString,
  ): SQLString {
    this.visit(o.left, collector);
    collector.append(" IS DISTINCT FROM ");
    this.visit(o.right, collector);
    return collector;
  }

  protected override bindBlock(): (index: number) => string {
    return BIND_BLOCK;
  }

  protected groupingArrayOrGroupingElement(o: Nodes.Unary, collector: SQLString): SQLString {
    if (Array.isArray(o.expr)) {
      collector.append("( ");
      this.visit(o.expr, collector);
      collector.append(" )");
    } else {
      return this.visit(o.expr, collector);
    }
    return collector;
  }
}

constSet(Visitors, "PostgreSQL", PostgreSQL);
