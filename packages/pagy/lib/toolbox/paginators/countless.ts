import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { toI } from "@blazetrails/ruby-compat/numeric";

import { Countless } from "../../classes/offset/countless.js";
import type { Request } from "../../classes/request.js";
import type { Options } from "../../pagy.js";
import { Pagy } from "../../pagy.js";

export const CountlessPaginator = {
  async paginate(collection: unknown, options: Options): Promise<[Countless, unknown]> {
    if (options.page == null || options.page === false)
      options.page = (options.request as Request).resolvePage({ forceInteger: false });

    if (typeof options.page === "string") {
      const [page, last] = stringSplit(options.page).map((s) => Number(toI(s)));
      options.page = Math.max(page ?? 0, 1);
      if (last != null && last > 0) options.last = last;
    }

    options.limit = (options.request as Request).resolveLimit();

    const pagy = new Countless(options);
    const records = pagy.records(collection);
    return [pagy, records instanceof Promise ? await records : records];
  },
};

Pagy.CountlessPaginator = CountlessPaginator;
