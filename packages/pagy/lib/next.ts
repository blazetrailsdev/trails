import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbInspect } from "@blazetrails/ruby-compat/object";

import type { Options } from "./pagy.js";

export class NextError extends ArgumentError {}

export const Discontinued = {
  /** @internal */
  assignOptions(this: object, options: Options = {}): unknown {
    const discontinued = Object.keys(options).filter((k) =>
      ["maxPages", "clientMaxLimit", "maxLimit"].includes(k),
    );
    if (discontinued.length === 0) return rbCallSuper(this, Discontinued.assignOptions, options);

    throw new NextError(
      `discontinued ${discontinued.map((k) => rbInspect(`:${k}`)).join(", ")}: ` +
        "check https://ddnexus.github.io/pagy/changelog/#deprecations for alternatives",
    );
  },
};
