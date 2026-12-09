import { rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";

import { Arguments, Searchkick } from "../../classes/offset/search.js";
import { Searcher } from "../../modules/searcher.js";
import type { Options } from "../../pagy.js";
import { Pagy } from "../../pagy.js";

export interface Results {
  totalCount: number;
  options?: { perPage: number; page: number };
  perPage?: number;
  currentPage?: number;
}

export const SearchkickPaginator = {
  async paginate(search: unknown, options: Options): Promise<unknown> {
    options.searchMethod ??= Searchkick.DEFAULT.searchMethod;
    options.maxResultWindow ??= Searchkick.DEFAULT.maxResultWindow;

    if (search instanceof Arguments) {
      return await Searcher.wrap(search, options, async () => {
        const [model, args, searchOptions, block] = search.toAry() as [
          unknown,
          unknown[] | null,
          Record<string, unknown>,
          unknown,
        ];
        searchOptions.perPage = options.limit;
        searchOptions.page = options.page;

        const results = (await rbFSend(
          model,
          options.searchMethod,
          ...(args ?? ["*"]),
          searchOptions,
          ...(block != null ? [block] : []),
        )) as Results;
        options.count = SearchkickPaginator.totalCountFrom(results, options);

        return [new Searchkick(options), results];
      });
    } else {
      options.limit = rbObjRespondTo(search, "options")
        ? (search as Results).options!.perPage
        : (search as Results).perPage;
      options.page = rbObjRespondTo(search, "options")
        ? (search as Results).options!.page
        : (search as Results).currentPage;
      options.count = SearchkickPaginator.totalCountFrom(search as Results, options);

      return new Searchkick(options);
    }
  },

  totalCountFrom(responseObject: Results, options: Options): number {
    return Math.min(options.maxResultWindow as number, responseObject.totalCount);
  },
};

Pagy.SearchkickPaginator = SearchkickPaginator;
