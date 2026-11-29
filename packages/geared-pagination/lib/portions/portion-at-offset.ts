import { GearedPagination as GearedPaginationSeat } from "../namespaces.js";
import type { Relation } from "@blazetrails/activerecord";
import { Ratios } from "../ratios.js";

/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- a relation over any model. */
type AnyRelation = Relation<any>;

export class PortionAtOffset {
  private _pageNumber: number;
  readonly ratios: Ratios;

  constructor({
    pageNumber = 1,
    perPage = new Ratios(),
  }: { pageNumber?: number; perPage?: Ratios } = {}) {
    this._pageNumber = pageNumber;
    this.ratios = perPage;
  }

  pageNumber(): number {
    return this._pageNumber;
  }

  from(scope: AnyRelation): AnyRelation {
    return scope.limit(this.limit()).offset(this.offset());
  }

  limit(): number {
    return this.ratios.get(this.pageNumber());
  }

  offset(): number {
    let variable = 0;
    const times = Math.min(this.pageNumber() - 1, this.ratios.size() - 1);
    for (let index = 0; index < times; index++) variable += this.ratios.get(index + 1);
    const fixed = Math.max(this.pageNumber() - this.ratios.size(), 0) * this.ratios.fixed();

    return variable + fixed;
  }

  nextParam(..._args: unknown[]): number {
    return this.pageNumber() + 1;
  }

  cacheKey(): string {
    return `${this.pageNumber()}:${this.ratios.cacheKey()}`;
  }
}

GearedPaginationSeat.PortionAtOffset = PortionAtOffset;
