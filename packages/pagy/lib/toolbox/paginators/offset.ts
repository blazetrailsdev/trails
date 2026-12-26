import type { Request } from "../../classes/request.js";
import { Offset } from "../../classes/offset/offset.js";
import { Countable } from "../../modules/abilities/countable.js";
import type { Options } from "../../pagy.js";
import { Pagy } from "../../pagy.js";

export const OffsetPaginator = {
  async paginate(collection: unknown, options: Options): Promise<[Offset, unknown]> {
    if (options.page == null || options.page === false)
      options.page = (options.request as Request).resolvePage();
    options.limit = (options.request as Request).resolveLimit();
    if (options.count == null || (options.count as unknown) === false)
      options.count = await Countable.getCount(collection, options);

    const pagy = new Offset(options);
    const records =
      Array.isArray(collection) && collection.constructor === Array
        ? (collection as unknown[]).slice(pagy.offset, pagy.offset + pagy.limit)
        : pagy.records(collection);

    return [pagy, records];
  },
};

Pagy.OffsetPaginator = OffsetPaginator;
