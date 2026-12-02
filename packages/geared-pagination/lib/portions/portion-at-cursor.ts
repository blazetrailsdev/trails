import { GearedPagination as GearedPaginationSeat } from "../namespaces.js";
import type { Relation } from "@blazetrails/activerecord";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { Cursor } from "../cursor.js";
import type { Order } from "../order.js";
import { Ratios } from "../ratios.js";

/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- a relation over any model. */
type AnyRelation = Relation<any>;
interface Node {
  or(other: Node): Node;
  and(other: Node): Node;
}
interface Table {
  get(name: string): { eq(v: unknown): Node; gt(v: unknown): Node; lt(v: unknown): Node };
}

export class PortionAtCursor {
  static Selection: typeof Selection;
  static Match: typeof Match;
  static Predicate: typeof Predicate;
  static Equal: typeof Equal;
  static Inequal: typeof Inequal;

  readonly cursor: Cursor;
  readonly orders: Order[];
  readonly ratios: Ratios;
  private froms?: Map<AnyRelation, AnyRelation>;

  constructor({
    cursor = new Cursor(),
    orderedBy,
    perPage = new Ratios(),
  }: {
    cursor?: Cursor;
    orderedBy: Order[];
    perPage?: Ratios;
  }) {
    this.cursor = cursor;
    this.orders = orderedBy;
    this.ratios = perPage;
  }

  pageNumber(): number {
    return this.cursor.pageNumber();
  }

  from(scope: AnyRelation): AnyRelation {
    this.froms ??= new Map();
    let from = this.froms.get(scope);
    if (from === undefined) {
      if (scope.orderValues.length === 0 && scope.limitValue == null) {
        from = this.selectionFrom(scope)
          .order(this.orderings() as never)
          .limit(this.limit());
      } else {
        throw new ArgumentError(
          `Can't paginate relation with ORDER BY or LIMIT clauses (got ${scope.toSql()})`,
        );
      }
      this.froms.set(scope, from);
    }
    return from;
  }

  async nextParam(scope: AnyRelation): Promise<string> {
    const last = (await this.from(scope).last()) as {
      slice(...keys: string[]): Record<string, unknown>;
    } | null;
    return Cursor.encode({
      pageNumber: this.pageNumber() + 1,
      values: last?.slice(...this.attributes()) ?? {},
    });
  }

  cacheKey(): string {
    return `${this.pageNumber()}:${this.ratios.cacheKey()}`;
  }

  /** @internal */
  private selectionFrom(scope: AnyRelation): AnyRelation {
    return new Selection(scope, this.orders).from(this.cursor);
  }

  /** @internal */
  private orderings(): Record<string, string> {
    return Object.fromEntries(this.orders.map((order) => [order.attribute, order.direction]));
  }

  /** @internal */
  private limit(): number {
    return this.ratios.get(this.pageNumber());
  }

  /** @internal */
  private attributes(): string[] {
    return this.orders.map((order) => order.attribute);
  }
}

export class Selection {
  readonly scope: AnyRelation;
  readonly orders: Order[];

  constructor(scope: AnyRelation, orders: Order[]) {
    this.scope = scope;
    this.orders = orders;
  }

  from(cursor: Cursor): AnyRelation {
    const condition = this.conditionOn(cursor);
    if (condition) {
      return this.scope.where(condition as never) as unknown as AnyRelation;
    } else {
      return this.scope.all();
    }
  }

  /** @internal */
  private table(): Table {
    return this.scope.table as unknown as Table;
  }

  /** @internal */
  private conditionOn(cursor: Cursor): Node | null {
    const conditions = this.conditionsOn(cursor);
    return conditions.length === 0 ? null : conditions.reduce((left, right) => left.or(right));
  }

  /** @internal */
  private conditionsOn(cursor: Cursor): Node[] {
    if (this.orders.every((order) => cursor.isInclude(order.attribute))) {
      return this.matches().map((match) => match.conditionOn(this.table(), cursor)!);
    } else {
      return [];
    }
  }

  /** @internal */
  private matches(): Match[] {
    const out: Match[] = [];
    for (let i = this.orders.length; i >= 1; i--) {
      out.push(new Match(this.orders[i - 1], this.orders.slice(0, i - 1)));
    }
    return out;
  }
}

export class Match {
  readonly head: Order;
  readonly tail: Order[];

  constructor(head: Order, tail: Order[]) {
    this.head = head;
    this.tail = tail;
  }

  conditionOn(table: Table, cursor: Cursor): Node | null {
    const conditions = this.conditionsOn(table, cursor);
    return conditions.length === 0 ? null : conditions.reduce((left, right) => left.and(right));
  }

  /** @internal */
  private conditionsOn(table: Table, cursor: Cursor): Node[] {
    return this.predicates().map((predicate) =>
      predicate.conditionOn(table, cursor.fetch(predicate.attribute())),
    );
  }

  /** @internal */
  private predicates(): Predicate[] {
    return [...this.tail.map((order) => new Equal(order)), new Inequal(this.head)];
  }
}

export class Predicate {
  readonly order: Order;

  constructor(order: Order) {
    this.order = order;
  }

  attribute(): string {
    return this.order.attribute;
  }

  conditionOn(_table: Table, _value: unknown): Node {
    throw new NotImplementedError();
  }
}

export class Equal extends Predicate {
  override conditionOn(table: Table, value: unknown): Node {
    return table.get(this.attribute()).eq(value);
  }
}

export class Inequal extends Predicate {
  override conditionOn(table: Table, value: unknown): Node {
    if (this.order.isAsc()) {
      return table.get(this.attribute()).gt(value);
    } else {
      return table.get(this.attribute()).lt(value);
    }
  }
}

PortionAtCursor.Selection = Selection;
PortionAtCursor.Match = Match;
PortionAtCursor.Predicate = Predicate;
PortionAtCursor.Equal = Equal;
PortionAtCursor.Inequal = Inequal;

GearedPaginationSeat.PortionAtCursor = PortionAtCursor;
