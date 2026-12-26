import { Keyset } from "../../classes/keyset/keyset.js";
import type { Request } from "../../classes/request.js";
import type { Options } from "../../pagy.js";
import { Pagy } from "../../pagy.js";

export const KeysetPaginator = {
  async paginate(set: unknown, options: Options): Promise<[Keyset, unknown[]]> {
    if (options.page == null || options.page === false)
      options.page = (options.request as Request).resolvePage({ forceInteger: false });
    options.limit = (options.request as Request).resolveLimit();

    const pagy = await Keyset.new(set, options);
    return [pagy, pagy.records];
  },
};

Pagy.KeysetPaginator = KeysetPaginator;
