import { constSet, extend, include, prepend } from "@blazetrails/ruby-compat/include";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbObjRespondTo, TopLevel } from "@blazetrails/ruby-compat/object";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";

import {
  InternalError,
  OptionError,
  TrailsI18nLoadError,
  RangeError,
} from "./classes/exceptions.js";
import { Deprecated } from "./deprecated.js";
import { Configurable } from "./modules/abilities/configurable.js";
import { B64 } from "./modules/b64.js";
import { EscapedValue, Linkable } from "./modules/abilities/linkable.js";
import { Discontinued, NextError } from "./next.js";
import { anchorTagFor } from "./toolbox/helpers/anchor-tags.js";
import { bootstrapHtmlFor } from "./toolbox/helpers/bootstrap/previous-next-html.js";
import { bulmaHtmlFor } from "./toolbox/helpers/bulma/previous-next-html.js";
import { DEFAULT_DATA_KEYS } from "./toolbox/helpers/data-hash.js";
import { DEFAULT_HEADERS_MAP } from "./toolbox/helpers/headers-hash.js";
import { HelperLoader, NumericHelperLoader } from "./toolbox/helpers/loaders.js";
import { dataPagyAttribute } from "./toolbox/helpers/support/data-pagy-attribute.js";
import { navAriaLabelAttribute } from "./toolbox/helpers/support/nav-aria-label-attribute.js";
import { SERIES_SLOTS } from "./toolbox/helpers/support/series.js";
import { wrapInputNavJs } from "./toolbox/helpers/support/wrap-input-nav-js.js";
import {
  pageLabels,
  sequels,
  wrapSeriesNavJs,
} from "./toolbox/helpers/support/wrap-series-nav-js.js";
import { wrapSeriesNav } from "./toolbox/helpers/support/wrap-series-nav.js";

export type Params = Record<string, unknown>;

export interface Options {
  limit?: number | string | null;
  limitKey?: string;
  pageKey?: string;
  rootKey?: string | null;
  page?: unknown;
  count?: number | null;
  clientLimit?: number | null;
  request?: unknown;
  [key: string]: unknown;
}

type A<F> = OmitThisParameter<F> extends (...args: infer P) => unknown ? P : never;
type R<F> = F extends (...args: never[]) => infer T ? T : never;

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface Pagy {
  /** @internal */
  composePageParam(page: unknown): unknown;
  /** @internal */
  composePageUrl(
    ...args: A<(typeof Linkable)["composePageUrl"]>
  ): R<(typeof Linkable)["composePageUrl"]>;
  /** @internal */
  composeUrl(...args: A<(typeof Linkable)["composeUrl"]>): R<(typeof Linkable)["composeUrl"]>;
  pageUrl(...args: A<HelperLoader["pageUrl"]>): R<HelperLoader["pageUrl"]>;
  dataHash(...args: A<HelperLoader["dataHash"]>): R<HelperLoader["dataHash"]>;
  headersHash(...args: A<HelperLoader["headersHash"]>): R<HelperLoader["headersHash"]>;
  urlsHash(...args: A<HelperLoader["urlsHash"]>): R<HelperLoader["urlsHash"]>;
  nextTag(...args: A<HelperLoader["nextTag"]>): R<HelperLoader["nextTag"]>;
  /** @internal */
  series(...args: A<HelperLoader["series"]>): R<HelperLoader["series"]>;
  /** @internal */
  pageLabel(...args: A<HelperLoader["pageLabel"]>): R<HelperLoader["pageLabel"]>;
  /** @internal */
  aLambda(...args: A<HelperLoader["aLambda"]>): R<HelperLoader["aLambda"]>;
  /** @internal */
  anchorTagFor(...args: A<typeof anchorTagFor>): R<typeof anchorTagFor>;
  /** @internal */
  dataPagyAttribute(...args: A<typeof dataPagyAttribute>): R<typeof dataPagyAttribute>;
  /** @internal */
  navAriaLabelAttribute(...args: A<typeof navAriaLabelAttribute>): R<typeof navAriaLabelAttribute>;
  /** @internal */
  wrapInputNavJs(...args: A<typeof wrapInputNavJs>): R<typeof wrapInputNavJs>;
  /** @internal */
  sequels(...args: A<typeof sequels>): R<typeof sequels>;
  /** @internal */
  pageLabels(...args: A<typeof pageLabels>): R<typeof pageLabels>;
  /** @internal */
  wrapSeriesNavJs(...args: A<typeof wrapSeriesNavJs>): R<typeof wrapSeriesNavJs>;
  /** @internal */
  wrapSeriesNav(...args: A<typeof wrapSeriesNav>): R<typeof wrapSeriesNav>;
}

type ConfigurableStatics = typeof Configurable & typeof Deprecated.Configurable;

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class Pagy {
  declare static sync: ConfigurableStatics["sync"];
  declare static devTools: ConfigurableStatics["devTools"];
  declare static translateWithTheSlowerI18nGemBang: ConfigurableStatics["translateWithTheSlowerI18nGemBang"];
  declare static options: ConfigurableStatics["options"];
  declare static syncJavascript: ConfigurableStatics["syncJavascript"];

  static VERSION = "43.8.9";
  static readonly ROOT = Object.freeze(new Pathname(import.meta.dirname).dirname());
  static readonly DEFAULT: Readonly<Options> = Object.freeze({
    limit: 20,
    limitKey: "limit",
    pageKey: "page",
  });
  static readonly JSONAPI_KEY = "page";
  static readonly PAGE_TOKEN = new EscapedValue("P ");
  static readonly LIMIT_TOKEN = new EscapedValue("L ");
  static readonly LABEL_TOKEN = "L";
  static readonly A_TAG = '<a style="display: none;">#</a>';
  static readonly DEFAULT_DATA_KEYS = DEFAULT_DATA_KEYS;
  static readonly DEFAULT_HEADERS_MAP = DEFAULT_HEADERS_MAP;
  static readonly SERIES_SLOTS = SERIES_SLOTS;

  static readonly OptionError = OptionError;
  static readonly RangeError = RangeError;
  static readonly TrailsI18nLoadError = TrailsI18nLoadError;
  static readonly InternalError = InternalError;
  static readonly EscapedValue = EscapedValue;
  static readonly B64 = B64;
  static readonly Linkable = Linkable;
  static readonly Configurable = Configurable;
  static readonly HelperLoader = HelperLoader;
  static readonly NumericHelperLoader = NumericHelperLoader;
  static NextError?: typeof NextError;
  declare static Request: typeof import("./classes/request.js").Request;
  declare static Offset: typeof import("./classes/offset/offset.js").Offset;
  declare static Search: typeof import("./classes/offset/search.js").Search;
  declare static SearchBase: typeof import("./classes/offset/search.js").SearchBase;
  declare static TrailsActiveSearch: typeof import("./classes/offset/search.js").TrailsActiveSearch;
  declare static ElasticsearchTrails: typeof import("./classes/offset/search.js").ElasticsearchTrails;
  declare static Meilisearch: typeof import("./classes/offset/search.js").Meilisearch;
  declare static Searchkick: typeof import("./classes/offset/search.js").Searchkick;
  declare static TypesenseTrails: typeof import("./classes/offset/search.js").TypesenseTrails;
  declare static Keyset: typeof import("./classes/keyset/keyset.js").Keyset;
  declare static Calendar: typeof import("./classes/calendar/calendar.js").Calendar;
  declare static Method: typeof import("./toolbox/paginators/method.js").Method;
  declare static Countable: typeof import("./modules/abilities/countable.js").Countable;
  declare static Rangeable: typeof import("./modules/abilities/rangeable.js").Rangeable;
  declare static Shiftable: typeof import("./modules/abilities/shiftable.js").Shiftable;
  declare static Searcher: typeof import("./modules/searcher.js").Searcher;
  declare static CalendarPaginator: typeof import("./toolbox/paginators/calendar.js").CalendarPaginator;
  declare static CountishPaginator: typeof import("./toolbox/paginators/countish.js").CountishPaginator;
  declare static CountlessPaginator: typeof import("./toolbox/paginators/countless.js").CountlessPaginator;
  declare static ElasticsearchTrailsPaginator: typeof import("./toolbox/paginators/elasticsearch-trails.js").ElasticsearchTrailsPaginator;
  declare static KeynavJsPaginator: typeof import("./toolbox/paginators/keynav-js.js").KeynavJsPaginator;
  declare static KeysetPaginator: typeof import("./toolbox/paginators/keyset.js").KeysetPaginator;
  declare static MeilisearchPaginator: typeof import("./toolbox/paginators/meilisearch.js").MeilisearchPaginator;
  declare static OffsetPaginator: typeof import("./toolbox/paginators/offset.js").OffsetPaginator;
  declare static TrailsActiveSearchPaginator: typeof import("./toolbox/paginators/trails-active-search.js").TrailsActiveSearchPaginator;
  declare static SearchkickPaginator: typeof import("./toolbox/paginators/searchkick.js").SearchkickPaginator;
  declare static TypesenseTrailsPaginator: typeof import("./toolbox/paginators/typesense-trails.js").TypesenseTrailsPaginator;
  declare static Discontinued: typeof import("./next.js").Discontinued;
  declare static Console: typeof import("./modules/console.js").Console;
  declare static SyncTask: typeof import("./tasks/sync.js").SyncTask;
  declare static I18n: import("./modules/i18n/i18n.js").I18n;
  static Deprecated?: typeof Deprecated;

  static OPTIONS: Options = {};

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  declare _page: number;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  declare _next: unknown;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  declare _in: number;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  declare _limit: number;
  /** @internal */
  declare _options: Readonly<Options>;
  /** @internal */
  declare _request: unknown;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  declare _previous?: number | null;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  declare _last?: number | null;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  declare _count?: number | null;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  declare _from?: unknown;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  declare _to?: unknown;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  declare _update?: unknown[];

  get page(): number {
    return this._page;
  }

  get next(): unknown {
    return this._next ?? null;
  }

  get in(): number {
    return this._in;
  }

  get limit(): number {
    return this._limit;
  }

  get options(): Readonly<Options> {
    return this._options;
  }

  /** @internal */
  isOffset(): boolean {
    return false;
  }

  /** @internal */
  isCountless(): boolean {
    return false;
  }

  /** @internal */
  isCalendar(): boolean {
    return false;
  }

  /** @internal */
  isSearch(): boolean {
    return false;
  }

  /** @internal */
  isKeyset(): boolean {
    return false;
  }

  /** @internal */
  isKeynav(): boolean {
    return false;
  }

  /** @internal */
  assignAndCheck(nameMin: Record<string, number>): void {
    for (const [name, min] of Object.entries(nameMin)) {
      const value = this._options[name];
      let integer: number;

      if (
        (value == null ||
          typeof value === "number" ||
          typeof value === "string" ||
          rbObjRespondTo(value, "toI")) &&
        (integer = Number(toI(value))) >= min
      ) {
        (this as unknown as Record<string, number>)[`_${name}`] = integer;
      } else {
        throw new OptionError(this, name, `>= ${min}`, value);
      }
    }
  }

  /** @internal */
  validateStringValues(options: Options): void {
    for (const key of Object.keys(options).filter((k) => k === "pageKey" || k === "limitKey")) {
      if (typeof options[key] !== "string") {
        throw new OptionError(this, key, "to be String", options[key]);
      }
    }
  }

  /** @internal */
  assignOptions(options: Options = {}): void {
    options = { ...options };
    this._request = options.request;
    delete options.request;
    this.validateStringValues(options);

    let default_: Options = {};
    let current = this.constructor as typeof Pagy;

    for (;;) {
      default_ = { ...current.DEFAULT, ...default_ };
      current = Object.getPrototypeOf(current) as typeof Pagy;
      if ((current as unknown) === Function.prototype) break;
    }

    for (const [k, v] of Object.entries(options)) {
      if (Object.hasOwn(default_, k) && (v == null || v === "")) delete options[k];
    }
    this._options = Object.freeze(Object.assign(default_, options));
  }

  static readonly NumericHelpers = {
    bootstrapHtmlFor,
    bulmaHtmlFor,
  };
}

export interface NumericHelpers {
  previousTag(
    ...args: A<NumericHelperLoader["previousTag"]>
  ): R<NumericHelperLoader["previousTag"]>;
  inputNavJs(...args: A<NumericHelperLoader["inputNavJs"]>): R<NumericHelperLoader["inputNavJs"]>;
  infoTag(...args: A<NumericHelperLoader["infoTag"]>): R<NumericHelperLoader["infoTag"]>;
  limitTagJs(...args: A<NumericHelperLoader["limitTagJs"]>): R<NumericHelperLoader["limitTagJs"]>;
  seriesNav(...args: A<NumericHelperLoader["seriesNav"]>): R<NumericHelperLoader["seriesNav"]>;
  seriesNavJs(
    ...args: A<NumericHelperLoader["seriesNavJs"]>
  ): R<NumericHelperLoader["seriesNavJs"]>;
  /** @internal */
  bootstrapSeriesNav(
    ...args: A<NumericHelperLoader["bootstrapSeriesNav"]>
  ): R<NumericHelperLoader["bootstrapSeriesNav"]>;
  /** @internal */
  bootstrapSeriesNavJs(
    ...args: A<NumericHelperLoader["bootstrapSeriesNavJs"]>
  ): R<NumericHelperLoader["bootstrapSeriesNavJs"]>;
  /** @internal */
  bootstrapInputNavJs(
    ...args: A<NumericHelperLoader["bootstrapInputNavJs"]>
  ): R<NumericHelperLoader["bootstrapInputNavJs"]>;
  /** @internal */
  bulmaSeriesNav(
    ...args: A<NumericHelperLoader["bulmaSeriesNav"]>
  ): R<NumericHelperLoader["bulmaSeriesNav"]>;
  /** @internal */
  bulmaSeriesNavJs(
    ...args: A<NumericHelperLoader["bulmaSeriesNavJs"]>
  ): R<NumericHelperLoader["bulmaSeriesNavJs"]>;
  /** @internal */
  bulmaInputNavJs(
    ...args: A<NumericHelperLoader["bulmaInputNavJs"]>
  ): R<NumericHelperLoader["bulmaInputNavJs"]>;
  /** @internal */
  bootstrapHtmlFor(...args: A<typeof bootstrapHtmlFor>): R<typeof bootstrapHtmlFor>;
  /** @internal */
  bulmaHtmlFor(...args: A<typeof bulmaHtmlFor>): R<typeof bulmaHtmlFor>;
}

constSet(TopLevel, "Pagy", Pagy);

include(Pagy.NumericHelpers, NumericHelperLoader);

extend(Pagy, Configurable);
include(Pagy, Linkable);
include(Pagy, HelperLoader);
Object.assign(Pagy.prototype, {
  anchorTagFor,
  dataPagyAttribute,
  navAriaLabelAttribute,
  wrapInputNavJs,
  sequels,
  pageLabels,
  wrapSeriesNavJs,
  wrapSeriesNav,
});

Pagy.Discontinued = Discontinued;

if (ENV["PAGY_NEXT"] === "true") {
  Pagy.VERSION = `${Pagy.VERSION}.next`;
  Pagy.NextError = NextError;
  prepend(Pagy, Discontinued);
} else {
  Pagy.Deprecated = Deprecated;
  prepend(Pagy, Deprecated.Pagy);
  Object.assign(Configurable, Deprecated.Configurable);
  extend(Pagy, Deprecated.Configurable);
}

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    Pagy?: typeof Pagy;
  }
}
