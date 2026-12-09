import { onLoad } from "@blazetrails/activesupport";
import { include } from "@blazetrails/ruby-compat/include";
import { Request } from "../../classes/request.js";
import { Pagy } from "../../pagy.js";
import type { Options } from "../../pagy.js";
import { CalendarPaginator } from "./calendar.js";
import { CountishPaginator } from "./countish.js";
import { CountlessPaginator } from "./countless.js";
import { ElasticsearchTrailsPaginator } from "./elasticsearch-trails.js";
import { KeynavJsPaginator } from "./keynav-js.js";
import { KeysetPaginator } from "./keyset.js";
import { MeilisearchPaginator } from "./meilisearch.js";
import { OffsetPaginator } from "./offset.js";
import { TrailsActiveSearchPaginator } from "./trails-active-search.js";
import { SearchkickPaginator } from "./searchkick.js";
import { TypesenseTrailsPaginator } from "./typesense-trails.js";

const paginators = Object.freeze({
  offset: OffsetPaginator,
  countless: CountlessPaginator,
  countish: CountishPaginator,
  keyset: KeysetPaginator,
  keynavJs: KeynavJsPaginator,
  calendar: CalendarPaginator,
  elasticsearchTrails: ElasticsearchTrailsPaginator,
  meilisearch: MeilisearchPaginator,
  trailsActiveSearch: TrailsActiveSearchPaginator,
  searchkick: SearchkickPaginator,
  typesenseTrails: TypesenseTrailsPaginator,
});

export type Paginator = keyof typeof paginators;

interface MethodHost {
  request: unknown;
}

type Paginate = (...args: unknown[]) => Promise<unknown>;

export const Method = {
  /** @internal */
  async pagy(
    this: MethodHost,
    paginator: Paginator | object | null = "offset",
    collection?: unknown,
    options: Options = {},
  ): Promise<unknown> {
    if (typeof paginator !== "string") {
      options = (collection as Options | undefined) ?? {};
      collection = paginator;
      paginator = "offset";
    }
    options = { ...options };
    const args =
      paginator === "calendar"
        ? [this, collection, options]
        : [collection, (options = { ...Pagy.OPTIONS, ...options })];

    if (options.jsonapi != null && options.jsonapi !== false) options.rootKey = Pagy.JSONAPI_KEY;
    options.request ??= this.request;
    options.request = new Request(options);

    return await (paginators[paginator].paginate as Paginate)(...args);
  },
};

Pagy.Method = Method;

onLoad("action_controller", function (this: object) {
  include(this, Method);
});
