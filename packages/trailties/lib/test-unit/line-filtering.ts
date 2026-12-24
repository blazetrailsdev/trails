import { extend, extended, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { Runner } from "./runner.js";

type Runnable = Parameters<typeof Runner.composeFilter>[0];

/** @internal */
export const MT5 = {
  run(this: Runnable, reporter: unknown, options: Record<string, unknown> = {}): unknown {
    options = { ...options, filter: Runner.composeFilter(this, options.filter) };

    return rbCallSuper(this, MT5.run, reporter, options);
  },
};

/** @internal */
export const LineFiltering = {
  MT5,

  [extended](obj: object): void {
    extend(obj, MT5);
  },
};
