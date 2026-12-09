import { Keynav } from "../../classes/keyset/keynav.js";
import { Keyset } from "../../classes/keyset/keyset.js";
import type { Request } from "../../classes/request.js";
import { Pagy } from "../../pagy.js";
import type { Options } from "../../pagy.js";
import { CountlessPaginator } from "./countless.js";

export const KeynavJsPaginator = {
  async paginate(set: unknown, options: Options): Promise<[Pagy, unknown]> {
    const page = (options.request as Request).resolvePage({ forceInteger: false }) as string | null;

    if (page?.includes(" ")) return await CountlessPaginator.paginate(set, { page, ...options });

    let pageArguments: unknown;
    if (typeof page === "string" && Array.isArray((pageArguments = Keyset.decode(page)))) {
      const cookie = (options.request as Request).cookie;
      if (cookie != null && cookie === pageArguments.shift()) options.page = pageArguments;
    }

    options.limit = (options.request as Request).resolveLimit();

    const pagy = await Keynav.new(set, options);
    return [pagy, pagy.records];
  },
};

Pagy.KeynavJsPaginator = KeynavJsPaginator;
