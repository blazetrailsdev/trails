import { rbFSend } from "@blazetrails/ruby-compat/object";

import { Arguments, TypesenseTrails } from "../../classes/offset/search.js";
import { Searcher } from "../../modules/searcher.js";
import type { Options } from "../../pagy.js";
import { Pagy } from "../../pagy.js";

interface Results {
  rawAnswer: { found: number; page: number; request_params: { per_page: number } };
}

export const TypesenseTrailsPaginator = {
  async paginate(search: unknown, options: Options): Promise<unknown> {
    if (search instanceof Arguments) {
      return await Searcher.wrap(search, options, async () => {
        const [model, args, searchOptions] = search.toAry() as [
          unknown,
          unknown[],
          Record<string, unknown>,
        ];
        searchOptions.perPage = options.limit;
        searchOptions.page = options.page;

        const method = (options.searchMethod || TypesenseTrails.DEFAULT.searchMethod) as string;
        const results = (await rbFSend(model, method, ...args, searchOptions)) as Results;
        options.count = results.rawAnswer.found;

        return [new TypesenseTrails(options), results];
      });
    } else {
      const results = search as Results;
      options.limit = results.rawAnswer.request_params.per_page;
      options.page = results.rawAnswer.page;
      options.count = results.rawAnswer.found;

      return new TypesenseTrails(options);
    }
  },
};

Pagy.TypesenseTrailsPaginator = TypesenseTrailsPaginator;
