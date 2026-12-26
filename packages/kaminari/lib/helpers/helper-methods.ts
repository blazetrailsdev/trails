import {
  I18n,
  htmlEscape,
  htmlSafe,
  include,
  type Included,
  isHtmlSafe,
  pluralize,
  reverseMerge,
  type SafeBuffer,
} from "@blazetrails/activesupport";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { PaginatableArray } from "../models/array-extension.js";
import { Kaminari } from "../namespaces.js";
import { Paginator, type PaginatorOptions } from "./paginator.js";
import { NextPage, PrevPage, type TagOptions, type Template } from "./tags.js";

interface Scope {
  limitValue: number | string | null;
  offsetValue: number | string | null;
  currentPage(): number;
  nextPage(): Promise<number | null>;
  prevPage(): Promise<number | null>;
  totalPages(): Promise<number>;
  totalCount(): number | Promise<number>;
  isOutOfRange(): Promise<boolean>;
  entryName(options?: { count?: number }): string;
}

interface UrlHost {
  request: { baseUrl: string };
  nextPagePath(scope: Scope, options?: TagOptions): Promise<string | null>;
  prevPagePath(scope: Scope, options?: TagOptions): Promise<string | null>;
  nextPageUrl(scope: Scope, options?: TagOptions): Promise<string | null>;
  pathToNextPage(scope: Scope, options?: TagOptions): Promise<string | null>;
  pathToPrevPage(scope: Scope, options?: TagOptions): Promise<string | null>;
}

interface ViewHost extends UrlHost {
  linkTo(name: unknown, options: unknown, htmlOptions: object): SafeBuffer | Promise<SafeBuffer>;
  t(key: string, options: Record<string, unknown>): string;
}

export async function nextPageUrl(
  this: UrlHost,
  scope: Scope,
  options: TagOptions = {},
): Promise<string | null> {
  if ((await scope.nextPage()) == null) return null;
  return `${this.request.baseUrl}${await this.nextPagePath(scope, options)}`;
}

export async function prevPageUrl(
  this: UrlHost,
  scope: Scope,
  options: TagOptions = {},
): Promise<string | null> {
  if ((await scope.prevPage()) == null) return null;
  return `${this.request.baseUrl}${await this.prevPagePath(scope, options)}`;
}

export async function nextPagePath(
  this: UrlHost,
  scope: Scope,
  options: TagOptions = {},
): Promise<string | null> {
  if ((await scope.nextPage()) == null) return null;
  return new NextPage(this, reverseMerge(options, { currentPage: scope.currentPage() })).url();
}

export async function prevPagePath(
  this: UrlHost,
  scope: Scope,
  options: TagOptions = {},
): Promise<string | null> {
  if ((await scope.prevPage()) == null) return null;
  return new PrevPage(this, reverseMerge(options, { currentPage: scope.currentPage() })).url();
}

export const UrlHelper = {
  nextPageUrl,
  urlToNextPage: nextPageUrl,

  /** @missingRailsArgs warn — PERMANENT */
  pathToNextUrl(this: UrlHost, scope: Scope, options: TagOptions = {}): Promise<string | null> {
    Kaminari.deprecator().warn(
      "pathToNextUrl is deprecated. Use nextPageUrl or urlToNextPage instead.",
    );
    return this.nextPageUrl(scope, options);
  },

  prevPageUrl,
  previousPageUrl: prevPageUrl,
  urlToPrevPage: prevPageUrl,
  urlToPreviousPage: prevPageUrl,

  nextPagePath,
  pathToNextPage: nextPagePath,

  prevPagePath,
  previousPagePath: prevPagePath,
  pathToPreviousPage: prevPagePath,
  pathToPrevPage: prevPagePath,
};

export interface PaginateOptions extends PaginatorOptions {
  paginatorClass?: new (template: Template, options?: PaginatorOptions) => { toString(): unknown };
  template?: Template;
  format?: string | null;
  remote?: boolean;
  data?: Record<string, unknown>;
}

type LinkBlock = () => unknown;

export async function linkToPreviousPage(
  this: ViewHost,
  scope: Scope,
  name: unknown,
  options: TagOptions | LinkBlock = {},
  block?: LinkBlock,
): Promise<unknown> {
  if (typeof options === "function") [options, block] = [{}, options];
  options = { ...options };
  const prevPage = await this.pathToPrevPage(scope, options);

  for (const key of ["params", "paramName", "format"]) delete options[key];
  options.rel ??= "prev";

  if (prevPage != null) {
    return this.linkTo(name, prevPage, options);
  } else if (block) {
    return block();
  }
  return null;
}

export const HelperMethods = {
  async paginate(
    this: ViewHost,
    scope: Scope,
    { paginatorClass = Paginator, template = null, ...options }: PaginateOptions = {},
  ): Promise<SafeBuffer> {
    options.data ??= {};
    options.totalPages ??= await scope.totalPages();
    options = reverseMerge(options, {
      currentPage: scope.currentPage(),
      perPage: scope.limitValue,
      remote: false,
    });

    const paginator = new paginatorClass(template ?? this, options);
    return (await paginator.toString()) as SafeBuffer;
  },

  linkToPreviousPage,
  linkToPrevPage: linkToPreviousPage,

  async linkToNextPage(
    this: ViewHost,
    scope: Scope,
    name: unknown,
    options: TagOptions | LinkBlock = {},
    block?: LinkBlock,
  ): Promise<unknown> {
    if (typeof options === "function") [options, block] = [{}, options];
    options = { ...options };
    const nextPage = await this.pathToNextPage(scope, options);

    for (const key of ["params", "paramName", "format"]) delete options[key];
    options.rel ??= "next";

    if (nextPage != null) {
      return this.linkTo(name, nextPage, options);
    } else if (block) {
      return block();
    }
    return null;
  },

  async pageEntriesInfo(
    this: ViewHost,
    collection: Scope,
    { entryName = null }: { entryName?: string | SafeBuffer | null } = {},
  ): Promise<SafeBuffer> {
    const records: unknown[] = rbObjRespondTo(collection, "records")
      ? await (collection as unknown as { records(): Promise<unknown[]> }).records()
      : rbFArray(collection);
    const pageSize = records.length;
    if (entryName != null) {
      const pluralized = pluralize(entryName.toString(), pageSize, I18n.locale() as string);
      entryName = isHtmlSafe(entryName) ? htmlSafe(pluralized) : pluralized;
    } else {
      entryName = collection.entryName({ count: pageSize }).toLowerCase();
    }
    entryName = htmlEscape(entryName);

    let info: string;
    if (await collection.isOutOfRange()) {
      info = this.t("helpers.page_entries_info.one_page.display_entries", {
        entry_name: entryName,
        count: 0,
      });
    } else if ((await collection.totalPages()) < 2) {
      info = this.t("helpers.page_entries_info.one_page.display_entries", {
        entry_name: entryName,
        count: await collection.totalCount(),
      });
    } else {
      const offsetValue = Number(collection.offsetValue);
      const from = offsetValue + 1;
      const to =
        collection instanceof PaginatableArray
          ? Math.min(offsetValue + collection.limitValue, collection.totalCount())
          : offsetValue + pageSize;

      info = this.t("helpers.page_entries_info.more_pages.display_entries", {
        entry_name: entryName,
        first: from,
        last: to,
        total: await collection.totalCount(),
      });
    }
    return htmlSafe(info);
  },

  async relNextPrevLinkTags(
    this: UrlHost,
    scope: Scope,
    options: TagOptions = {},
  ): Promise<SafeBuffer> {
    const nextPage = await this.pathToNextPage(scope, options);
    const prevPage = await this.pathToPrevPage(scope, options);

    let output = "";
    if (nextPage != null) output += `<link rel="next" href="${nextPage}">`;
    if (prevPage != null) output += `<link rel="prev" href="${prevPage}">`;
    return htmlSafe(output);
  },
};

include(HelperMethods, UrlHelper);

declare module "@blazetrails/actionview" {
  interface Base extends Included<typeof UrlHelper>, Included<typeof HelperMethods> {}
}
