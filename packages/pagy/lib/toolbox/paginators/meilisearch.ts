import { rbFSend } from "@blazetrails/ruby-compat/object";

import { Arguments, Meilisearch } from "../../classes/offset/search.js";
import { Searcher } from "../../modules/searcher.js";
import type { Options } from "../../pagy.js";
import { Pagy } from "../../pagy.js";

interface Results {
  rawAnswer: { totalHits: number; hitsPerPage: number; page: number };
}

export const MeilisearchPaginator = {
  async paginate(search: unknown, options: Options): Promise<unknown> {
    if (search instanceof Arguments) {
      return await Searcher.wrap(search, options, async () => {
        const [model, args, searchOptions] = search.toAry() as [
          unknown,
          unknown[],
          Record<string, unknown>,
        ];
        searchOptions.hitsPerPage = options.limit;
        searchOptions.page = options.page;

        const method = (options.searchMethod ?? Meilisearch.DEFAULT.searchMethod) as string;
        const results = (await rbFSend(model, method, ...args, searchOptions)) as Results;
        options.count = results.rawAnswer.totalHits;

        return [new Meilisearch(options), results];
      });
    } else {
      const results = search as Results;
      options.limit = results.rawAnswer.hitsPerPage;
      options.page = results.rawAnswer.page;
      options.count = results.rawAnswer.totalHits;

      return new Meilisearch(options);
    }
  },
};

Pagy.MeilisearchPaginator = MeilisearchPaginator;
