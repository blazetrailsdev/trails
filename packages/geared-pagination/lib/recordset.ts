import { GearedPagination as GearedPaginationSeat } from "./namespaces.js";
import type { Relation } from "@blazetrails/activerecord";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { Cursor } from "./cursor.js";
import { Order } from "./order.js";
import { Page } from "./page.js";
import { PortionAtCursor } from "./portions/portion-at-cursor.js";
import { PortionAtOffset } from "./portions/portion-at-offset.js";
import { Ratios } from "./ratios.js";

/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- a relation over any model. */
type AnyRelation = Relation<any>;

export class Recordset {
  readonly records: AnyRelation;
  readonly orders: Order[];
  readonly ratios: Ratios;
  private _pageCount?: number;
  private _recordsCount?: number;

  constructor(
    records: AnyRelation,
    { orderedBy = null, perPage = null }: { orderedBy?: unknown; perPage?: unknown } = {},
  ) {
    this.records = records;
    this.orders = Order.wrapMany(orderedBy);
    this.ratios = new Ratios(perPage);
  }

  page(param: unknown): Page {
    return new Page(this.portionFor(param), { from: this });
  }

  async pageCount(): Promise<number> {
    if (this._pageCount === undefined) {
      let count = 0;
      let residual = await this.recordsCount();

      while (residual > 0) {
        count += 1;
        residual = residual - this.ratios.get(count);
      }

      this._pageCount = count > 0 ? count : 1;
    }
    return this._pageCount;
  }

  async recordsCount(): Promise<number> {
    return (this._recordsCount ??= Number(
      await this.records.unscope(":limit").unscope(":offset").unscope(":select").count(),
    ));
  }

  /** @internal */
  private portionFor(param: unknown): PortionAtCursor | PortionAtOffset {
    if (this.orders.length === 0) {
      return new PortionAtOffset({ pageNumber: this.pageNumberFrom(param), perPage: this.ratios });
    } else {
      return new PortionAtCursor({
        cursor: this.cursorFrom(param),
        orderedBy: this.orders,
        perPage: this.ratios,
      });
    }
  }

  /** @internal */
  private pageNumberFrom(param: unknown): number {
    return Number(toI(param)) > 0 ? Number(toI(param)) : 1;
  }

  /** @internal */
  private cursorFrom(param: unknown): Cursor {
    return Cursor.fromParam(param as string | null) as Cursor;
  }
}

GearedPaginationSeat.Recordset = Recordset;
