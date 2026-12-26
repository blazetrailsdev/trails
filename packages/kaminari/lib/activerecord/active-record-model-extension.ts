import type { Base, Relation } from "@blazetrails/activerecord";
import { Concern, extend, include } from "@blazetrails/activesupport";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { rbStrToI } from "@blazetrails/ruby-compat/string/convert";
import { ConfigurationMethods } from "../models/configuration-methods.js";
import { PageScopeMethods, type PageScope } from "../models/page-scope-methods.js";
import { Kaminari } from "../namespaces.js";
import {
  ActiveRecordRelationMethods,
  type EntryNameOptions,
} from "./active-record-relation-methods.js";

export const ActiveRecordPageScope = {};
include(ActiveRecordPageScope, PageScopeMethods);
include(ActiveRecordPageScope, ActiveRecordRelationMethods);

type Model = typeof Base & {
  maxPerPage(): number | null;
  defaultPerPage(): number;
};

export const ActiveRecordModelExtension = {};

export function isPaginated(): boolean {
  return false;
}

extend(ActiveRecordModelExtension, Concern);
(
  ActiveRecordModelExtension as unknown as {
    included(base: null, block: (this: Model) => void): void;
  }
).included(null, function (this: Model) {
  include(this, ConfigurationMethods);

  extend(this, {
    isPaginated,

    [Kaminari.config().pageMethodName](this: Model, num: unknown = null): Relation<Base> {
      num =
        typeof num === "string"
          ? rbStrToI(num)
          : num == null || typeof num === "number" || rbObjRespondTo(num, "toI")
            ? toI(num)
            : 1;
      const maxPerPage = this.maxPerPage();
      const perPage =
        maxPerPage != null && this.defaultPerPage() > maxPerPage
          ? maxPerPage
          : this.defaultPerPage();
      const page = Number(num) - 1;
      return this.all()
        .spawn()
        .limitBang(perPage)
        .offsetBang(perPage * (page < 0 ? 0 : page))
        .extendingBang(ActiveRecordPageScope) as Relation<Base>;
    },
  });
});

declare module "@blazetrails/activerecord/base.js" {
  namespace Base {
    function page<T extends typeof Base>(this: T, num?: unknown): Relation<InstanceType<T>>;
    function isPaginated(): boolean;
    function paginatesPer(val: number | null): void;
    function defaultPerPage(): number;
    function maxPaginatesPer(val: number | null): void;
    function maxPerPage(): number | null;
    function maxPages(val?: number | null | "none"): number | null;
    function maxPagesPer(val: number | null): number | null;
  }
}

declare module "@blazetrails/activerecord" {
  /* eslint-disable-next-line unused-imports/no-unused-vars -- a merged declaration repeats the type parameters. */
  interface RelationScopes<T extends import("@blazetrails/activerecord").Base> extends PageScope {
    page(num?: unknown): this;
    entryName(options?: EntryNameOptions): string;
    totalCount(columnName?: string, _options?: unknown): Promise<number>;
    withoutCount(): this;
  }
}
