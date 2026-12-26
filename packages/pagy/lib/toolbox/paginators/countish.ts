import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { toI } from "@blazetrails/ruby-compat/numeric";

import { Countish } from "../../classes/offset/countish.js";
import { Offset } from "../../classes/offset/offset.js";
import type { Request } from "../../classes/request.js";
import { Countable } from "../../modules/abilities/countable.js";
import type { Options } from "../../pagy.js";
import { Pagy } from "../../pagy.js";

export const CountishPaginator = {
  async paginate(collection: unknown, options: Options): Promise<[Countish, unknown]> {
    if (options.page == null || options.page === false)
      options.page = (options.request as Request).resolvePage({ forceInteger: false });
    let count: number | null | undefined;
    let epoch: number | null | undefined;

    if (typeof options.page === "string") {
      let page: number | undefined;
      [page, count, epoch] = stringSplit(options.page).map((s) => Number(toI(s)));
      options.page = Math.max(page ?? 0, 1);
      if (!(count != null && count >= 0 && count <= Offset.MAX_OFFSET)) count = null;
    }

    options.limit = (options.request as Request).resolveLimit();
    await CountishPaginator.setupOptions(count, epoch, collection, options);

    const pagy = new Countish(options);
    return [pagy, pagy.records(collection)];
  },

  async setupOptions(
    count: number | null | undefined,
    epoch: number | null | undefined,
    collection: unknown,
    options: Options,
  ): Promise<void> {
    const now = Math.floor(Date.now() / 1000);
    const ttl = options.ttl as number | null | undefined;
    const ongoing =
      ttl == null ||
      (ttl as unknown) === false ||
      (epoch != null && epoch <= now && now < epoch + ttl);

    if (
      (options.count == null || (options.count as unknown) === false) &&
      count != null &&
      ongoing
    ) {
      options.count = count;
      if (ttl != null && (ttl as unknown) !== false) options.epoch = epoch;
    } else {
      if (options.count == null || (options.count as unknown) === false)
        options.count = await Countable.getCount(collection, options);
      if (ttl != null && (ttl as unknown) !== false) options.epoch = now;
    }
  },
};

Pagy.CountishPaginator = CountishPaginator;
