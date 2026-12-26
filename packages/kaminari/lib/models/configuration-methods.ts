import { Concern, extend } from "@blazetrails/activesupport";
import { Kaminari } from "../namespaces.js";

interface ConfigurationHost {
  _defaultPerPage?: number | null;
  _maxPerPage?: number | null;
  _maxPages?: number | null;
}

export const ClassMethods = {
  paginatesPer(this: ConfigurationHost, val: number | null): void {
    this._defaultPerPage = val;
  },

  defaultPerPage(this: ConfigurationHost): number {
    return (
      (Object.hasOwn(this, "_defaultPerPage") ? this._defaultPerPage : null) ??
      Kaminari.config().defaultPerPage
    );
  },

  maxPaginatesPer(this: ConfigurationHost, val: number | null): unknown {
    return (this._maxPerPage = val);
  },

  maxPerPage(this: ConfigurationHost): number | null {
    return (
      (Object.hasOwn(this, "_maxPerPage") ? this._maxPerPage : null) ?? Kaminari.config().maxPerPage
    );
  },

  maxPages(this: ConfigurationHost, val: number | null | ":none" = ":none"): number | null {
    if (val === ":none") {
      return (
        (Object.hasOwn(this, "_maxPages") ? this._maxPages : null) ?? Kaminari.config().maxPages
      );
    } else {
      return (this._maxPages = val);
    }
  },

  /** @missingRailsArgs warn — PERMANENT */
  maxPagesPer(
    this: ConfigurationHost & { maxPages(val: number | null): number | null },
    val: number | null,
  ): number | null {
    Kaminari.deprecator().warn("maxPagesPer is deprecated. Use maxPages instead.");
    return this.maxPages(val);
  },
};

export const ConfigurationMethods = { ClassMethods };

extend(ConfigurationMethods, Concern);
