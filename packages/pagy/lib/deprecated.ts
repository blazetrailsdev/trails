import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";

import type { Options, Pagy as PagyClass } from "./pagy.js";

interface DeprecatedHost {
  _options: Options;
  _page: number;
  _last: number | null;
  records: unknown;
  uptoMaxPages(value: number | null): number | null;
}

function clientMaxLimit(options: Options): void {
  if (options.clientLimit == null || (options.clientLimit as unknown) === false)
    options.clientLimit = (
      options.maxLimit != null && options.maxLimit !== false
        ? options.maxLimit
        : (options.clientMaxLimit ?? null)
    ) as number | null;
  for (const key of ["maxLimit", "clientMaxLimit"]) {
    const deleted = options[key];
    delete options[key];
    if (deleted != null && deleted !== false) {
      warn(`[PAGY] the ${rbInspect(`:${key}`)} option is deprecated: use :clientLimit instead.`);
    }
  }
}

export const Pagy = {
  /** @internal */
  assignOptions(this: object, options: Options = {}): unknown {
    options = { ...options };
    if (Object.hasOwn(options, "maxPages")) {
      warn(
        "[PAGY] the :maxPages option is deprecated: " +
          "use https://ddnexus.github.io/pagy/guides/how-to/#paginate-only-max-records instead.",
      );
    }
    Deprecated.clientMaxLimit(options);
    return rbCallSuper(this, Pagy.assignOptions, options);
  },
};

export const Request = {
  resolveLimit(this: DeprecatedHost): unknown {
    Deprecated.clientMaxLimit(this._options);
    return rbCallSuper(this, Request.resolveLimit);
  },
};

export const Offset = {
  /** @internal */
  assignLast(this: DeprecatedHost): void {
    rbCallSuper(this, Offset.assignLast);
    const maxPages = this._options.maxPages as number | null | undefined;
    if (maxPages != null && (maxPages as unknown) !== false && this._last! > maxPages)
      this._last = maxPages;
  },
};

export const Countless = {
  /** @internal */
  finalize(this: DeprecatedHost, fetchedSize: number): unknown {
    const result = rbCallSuper(this, Countless.finalize, fetchedSize);
    this._last = this.uptoMaxPages(this._last);
    return result;
  },

  /** @internal */
  uptoMaxPages(this: DeprecatedHost, value: number | null): number | null {
    const maxPages = this._options.maxPages as number | null | undefined;
    if (!(
      value != null &&
      (value as unknown) !== false &&
      maxPages != null &&
      (maxPages as unknown) !== false
    ))
      return value;

    return Math.min(value, maxPages);
  },
};

const keynavNext = Object.getOwnPropertyDescriptor(
  {
    get next(): unknown {
      const self = this as unknown as DeprecatedHost;
      void self.records;
      const maxPages = self._options.maxPages as number | null | undefined;
      if (maxPages != null && (maxPages as unknown) !== false && self._page >= maxPages)
        return null;
      return rbCallSuper(self, keynavNext);
    },
  },
  "next",
)!.get!;

export const Keynav = Object.defineProperty({}, "next", {
  get: keynavNext,
  enumerable: true,
  configurable: true,
}) as { readonly next: unknown };

const Configurable = {
  options(this: typeof PagyClass): Options {
    warn("[PAGY] 'Pagy.options' is deprecated: use 'Pagy::OPTIONS directly'");
    return this.OPTIONS;
  },

  syncJavascript(
    this: typeof PagyClass,
    destination: string | Pathname,
    ...targets: string[]
  ): void {
    warn(
      "[PAGY] 'Pagy.sync_javascript(...)' is deprecated: use 'Pagy.sync(:javascript, ...)' instead.",
    );
    (this as unknown as { sync(...args: unknown[]): void }).sync(
      "javascript",
      destination,
      ...targets,
    );
  },
};

export const Deprecated = {
  clientMaxLimit,
  Pagy,
  Request,
  Offset,
  Countless,
  Keynav,
  Configurable,
};
