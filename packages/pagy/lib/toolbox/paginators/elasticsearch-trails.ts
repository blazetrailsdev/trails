import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";

import { Arguments, ElasticsearchTrails } from "../../classes/offset/search.js";
import { Searcher } from "../../modules/searcher.js";
import type { Options } from "../../pagy.js";
import { Pagy } from "../../pagy.js";

type Hash = Record<string, unknown>;

export interface ResponseObject {
  search: { definition: unknown; options: Hash };
  response?: { hits: { total: unknown } };
  rawResponse?: { hits: { total: unknown } };
}

function isHash(value: unknown): value is Hash {
  return (
    typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype
  );
}

export const ElasticsearchTrailsPaginator = {
  async paginate(search: unknown, options: Options): Promise<unknown> {
    options.searchMethod ??= ElasticsearchTrails.DEFAULT.searchMethod;
    options.maxResultWindow ??= ElasticsearchTrails.DEFAULT.maxResultWindow;

    if (search instanceof Arguments) {
      return await Searcher.wrap(search, options, async () => {
        const [model, args, searchOptions] = search.toAry() as [unknown, unknown[], Hash];
        searchOptions.size = options.limit;
        searchOptions.from = (options.limit as number) * (((options.page as number) ?? 1) - 1);

        const responseObject = await rbFSend(model, options.searchMethod, ...args, searchOptions);
        options.count = ElasticsearchTrailsPaginator.totalCountFrom(
          responseObject as ResponseObject,
          options,
        );

        return [new ElasticsearchTrails(options), responseObject];
      });
    } else {
      const [from, size] = ElasticsearchTrailsPaginator.paginationParamsFrom(
        search as ResponseObject,
      );
      options.limit = size;
      options.page = Math.floor((from ?? 0) / options.limit) + 1;
      options.count = ElasticsearchTrailsPaginator.totalCountFrom(
        search as ResponseObject,
        options,
      );

      return new ElasticsearchTrails(options);
    }
  },

  paginationParamsFrom(responseObject: ResponseObject): [number, number] {
    let definition = responseObject.search.definition;
    if (!isHash(definition) && rbObjRespondTo(definition, "toHash")) {
      definition = (definition as { toHash(): unknown }).toHash();
    }
    const container =
      (isHash(definition) && ((definition.body as Hash | undefined) ?? definition)) ||
      responseObject.search.options;
    const from = toI(container.from) as number;
    let size = toI(container.size) as number;
    if (size === 0) size = 10;

    return [from, size];
  },

  totalCountFrom(responseObject: ResponseObject, options: Options): number {
    const total = rbObjRespondTo(responseObject, "response")
      ? responseObject.response!.hits.total
      : responseObject.rawResponse!.hits.total;
    const value = isHash(total) ? total.value : total;

    return Math.min(options.maxResultWindow as number, value as number);
  },
};

Pagy.ElasticsearchTrailsPaginator = ElasticsearchTrailsPaginator;
