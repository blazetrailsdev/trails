import { GearedPagination as GearedPaginationSeat } from "./namespaces.js";
import { Concern, extend } from "@blazetrails/activesupport";
import { Headers } from "./headers.js";
import { Page } from "./page.js";
import { Recordset } from "./recordset.js";
/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- a relation over any model. */
type AnyRelation = any;

type HeadersController = ConstructorParameters<typeof Headers>[0]["controller"];

interface ControllerHost extends HeadersController {
  page?: unknown;
  params: { get(key: string): unknown };
  currentPageFrom(records: AnyRelation, options?: { orderedBy?: unknown; perPage?: unknown }): Page;
  isGearedPage(): boolean;
  currentPageParam(): unknown;
}

interface ControllerClass {
  afterAction(name: string): void;
  etag(etagger: (this: ControllerHost) => unknown): void;
}

export const Controller = {
  /** @internal */
  setPageAndExtractPortionFrom(
    this: ControllerHost,
    records: AnyRelation,
    { orderedBy = null, perPage = null }: { orderedBy?: unknown; perPage?: unknown } = {},
  ): AnyRelation {
    const page = this.currentPageFrom(records, { orderedBy, perPage });
    this.page = page;
    return page.records();
  },

  /** @internal */
  currentPageFrom(
    this: ControllerHost,
    records: AnyRelation,
    { orderedBy = null, perPage = null }: { orderedBy?: unknown; perPage?: unknown } = {},
  ): Page {
    return new Recordset(records, { orderedBy, perPage }).page(this.currentPageParam());
  },

  /** @internal */
  async setPaginatedHeaders(this: ControllerHost): Promise<void> {
    if (this.isGearedPage()) {
      await new Headers({ page: this.page as Page, controller: this }).apply();
    }
  },

  /** @internal */
  isGearedPage(this: ControllerHost): boolean {
    return this.page instanceof Page;
  },

  /** @internal */
  currentPageParam(this: ControllerHost): unknown {
    return this.params.get("page");
  },
};

extend(Controller, Concern);
(
  Controller as unknown as {
    included(base: null, block: (this: ControllerClass) => void): void;
  }
).included(null, function (this: ControllerClass) {
  this.afterAction(":setPaginatedHeaders");
  this.etag(function (this: ControllerHost) {
    return this.isGearedPage() ? this.page : null;
  });
});

GearedPaginationSeat.Controller = Controller;
