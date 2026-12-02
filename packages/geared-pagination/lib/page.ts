import { GearedPagination as GearedPaginationSeat } from "./namespaces.js";
import type { Relation } from "@blazetrails/activerecord";
import { deprecate } from "@blazetrails/activesupport";
import { deprecator, isTrails71 } from "./geared-pagination.js";
import type { PortionAtCursor } from "./portions/portion-at-cursor.js";
import type { PortionAtOffset } from "./portions/portion-at-offset.js";
import type { Recordset } from "./recordset.js";

type Portion = PortionAtCursor | PortionAtOffset;
/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- a relation over any model. */
type AnyRelation = Relation<any>;

export class Page {
  readonly recordset: Recordset;
  private portion: Portion;
  private _records?: AnyRelation;

  constructor(portion: Portion, { from }: { from: Recordset }) {
    this.portion = portion;
    this.recordset = from;
  }

  number(): number {
    return this.portion.pageNumber();
  }

  records(): AnyRelation {
    return (this._records ??= this.portion.from(this.recordset.records));
  }

  async isUsed(): Promise<boolean> {
    return (await this.records().load()).isAny();
  }

  async isEmpty(): Promise<boolean> {
    return (await this.records().load()).isNone();
  }

  isFirst(): boolean {
    return this.number() === 1;
  }

  async isOnly(): Promise<boolean> {
    return (await this.recordset.pageCount()) === 1;
  }

  async isLast(): Promise<boolean> {
    return this.number() === (await this.recordset.pageCount());
  }

  async isBeforeLast(): Promise<boolean> {
    return this.number() < (await this.recordset.pageCount());
  }

  nextParam(): Promise<string> | number {
    return this.portion.nextParam(this.recordset.records);
  }

  nextNumber(): Promise<string> | number {
    return this.nextParam();
  }

  cacheKey(): string {
    return `page/${this.portion.cacheKey()}`;
  }
}

if (isTrails71()) {
  deprecate.call(Page, { nextNumber: "use #next_param instead", deprecator: deprecator() });
} else {
  deprecate.call(Page, { nextNumber: "use #next_param instead" });
}

GearedPaginationSeat.Page = Page;
