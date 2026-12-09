import { rbFSend } from "@blazetrails/ruby-compat/object";

import type { Request } from "../classes/request.js";
import { Pagy } from "../pagy.js";
import type { Options } from "../pagy.js";

type Call = [name: string, args: unknown[], kwargs: Record<string, unknown>, block: unknown];

export const Searcher = {
  async wrap<P extends Pagy, R>(
    searchArguments: { toAry(): unknown[] },
    options: Options,
    block: () => Promise<[P, R]> | [P, R],
  ): Promise<[P, unknown]> {
    Searcher.resolve(options);
    const [pagy, results] = await block();
    const calls = searchArguments.toAry().at(-1) as Call[];

    return [pagy, Searcher.chain(results, calls)];
  },

  resolve(options: Options): void {
    options.page ||= (options.request as Request).resolvePage();
    options.limit = (options.request as Request).resolveLimit();
  },

  chain(receiver: unknown, calls: Call[]): unknown {
    return calls.reduce(
      (object, [name, args, kwargs, block]) =>
        rbFSend(
          object,
          name,
          ...args,
          ...(Object.keys(kwargs).length > 0 ? [kwargs] : []),
          ...(block != null ? [block] : []),
        ),
      receiver,
    );
  },
};

Pagy.Searcher = Searcher;
