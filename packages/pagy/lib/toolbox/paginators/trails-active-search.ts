import { rbFSend } from "@blazetrails/ruby-compat/object";

import { Arguments, TrailsActiveSearch } from "../../classes/offset/search.js";
import { Searcher } from "../../modules/searcher.js";
import type { Options } from "../../pagy.js";
import { Pagy } from "../../pagy.js";

interface Results {
  total: number;
  _limit: number;
  _offset?: number | null;
}

interface Query {
  limit(value: number): { offset(value: number): { results: Results | Promise<Results> } };
}

export const TrailsActiveSearchPaginator = {
  async paginate(search: unknown, options: Options): Promise<unknown> {
    if (search instanceof Arguments) {
      Searcher.resolve(options);
      const [model, args, searchOptions, block, calls] = search.toAry() as [
        unknown,
        unknown[],
        Record<string, unknown>,
        unknown,
        Parameters<typeof Searcher.chain>[1],
      ];
      const method = (options.searchMethod ?? TrailsActiveSearch.DEFAULT.searchMethod) as string;
      const query = Searcher.chain(
        rbFSend(
          model,
          method,
          ...args,
          ...(Object.keys(searchOptions).length > 0 ? [searchOptions] : []),
          ...(block != null ? [block] : []),
        ),
        calls,
      ) as Query;
      const results = await query
        .limit(options.limit as number)
        .offset((options.limit as number) * ((options.page as number) - 1)).results;
      options.count = results.total;

      return [new TrailsActiveSearch(options), results];
    } else {
      const results = search as Results;
      const limit = results._limit;
      const offset = results._offset ?? 0;
      options.limit = limit;
      options.page = Math.floor(offset / limit) + 1;
      options.count = results.total;

      return new TrailsActiveSearch(options);
    }
  },
};

Pagy.TrailsActiveSearchPaginator = TrailsActiveSearchPaginator;
