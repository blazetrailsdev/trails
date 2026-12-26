import { isPresent } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { FloatDomainError } from "@blazetrails/ruby-compat/float-domain-error";
import { fixDiv, toI } from "@blazetrails/ruby-compat/numeric";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { rbStrToI } from "@blazetrails/ruby-compat/string/convert";
import { ZeroDivisionError } from "@blazetrails/ruby-compat/rational";
import { ZeroPerPageOperation } from "../exceptions.js";
import { Kaminari } from "../namespaces.js";

export interface PageScope {
  per(num: unknown, options?: { maxPerPage?: number | null }): this;
  maxPaginatesPer(newMaxPerPage: number | null): this;
  padding(num: unknown): this;
  totalPages(): Promise<number>;
  currentPage(): number;
  currentPerPage(): number;
  nextPage(): Promise<number | null>;
  prevPage(): Promise<number | null>;
  isFirstPage(): boolean;
  isLastPage(): Promise<boolean>;
  isOutOfRange(): Promise<boolean>;
  isPaginated(): boolean;
}

export interface PageScopeHost extends PageScope {
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _per?: number | null;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _maxPerPage?: number | null;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _padding?: number | null;
  limitValue: number;
  offsetValue: number;
  defaultPerPage(): number;
  maxPerPage(): number | null;
  maxPages(): number | null;
  limit(num: number): this;
  offset(num: number): this;
  limitAndOffset(newLimit: number, newOffset: number): this;
  totalCount(): number | Promise<number>;
}

export const PageScopeMethods = {
  per(
    this: PageScopeHost,
    num: unknown,
    { maxPerPage = null }: { maxPerPage?: number | null } = {},
  ): PageScopeHost {
    maxPerPage ??=
      (Object.hasOwn(this, "_maxPerPage") ? this._maxPerPage : null) ?? this.maxPerPage();
    let n = Number(typeof num === "string" ? rbStrToI(num) : toI(num));
    if (n < 0 || !/^\d/.test(rbObjAsString(num))) return this;

    const perValue = n;
    let scope: PageScopeHost;
    if (n === 0) {
      scope = this.limit(n);
    } else {
      if (maxPerPage != null && maxPerPage < n) n = maxPerPage;
      const paddingValue = (Object.hasOwn(this, "_padding") ? this._padding : null) ?? 0;
      const pageOffset =
        this.limitValue === 0 ? 0 : fixDiv(this.offsetValue - paddingValue, this.limitValue) * n;
      scope = this.limitAndOffset(n, pageOffset + paddingValue);
    }
    scope._per = perValue;
    return scope;
  },

  maxPaginatesPer(this: PageScopeHost, newMaxPerPage: number | null): PageScopeHost {
    const scope = this.per(
      (Object.hasOwn(this, "_per") ? this._per : null) ?? this.defaultPerPage(),
      {
        maxPerPage: newMaxPerPage,
      },
    );
    scope._maxPerPage = newMaxPerPage;
    return scope;
  },

  padding(this: PageScopeHost, num: unknown): PageScopeHost {
    const padding = Number(typeof num === "string" ? rbStrToI(num) : toI(num));
    if (padding < 0) throw new ArgumentError("padding must not be negative");
    const scope = this.offset(this.offsetValue + padding);
    scope._padding = padding;
    return scope;
  },

  async totalPages(this: PageScopeHost): Promise<number> {
    try {
      let countWithoutPadding = await this.totalCount();
      if (Object.hasOwn(this, "_padding") && this._padding != null)
        countWithoutPadding -= this._padding;
      if (countWithoutPadding < 0) countWithoutPadding = 0;

      // eslint-disable-next-line blazetrails/ruby-compat-native-required -- `toI` raises FloatDomainError for `per(0)`; Math.trunc does not.
      const totalPagesCount = Number(toI(Math.ceil(countWithoutPadding / this.limitValue)));
      const maxPages = this.maxPages();
      return maxPages != null && maxPages < totalPagesCount ? maxPages : totalPagesCount;
    } catch (e) {
      if (!(e instanceof FloatDomainError)) throw e;
      throw new ZeroPerPageOperation(
        "The number of total pages was incalculable. Perhaps you called .per(0)?",
      );
    }
  },

  currentPage(this: PageScopeHost): number {
    try {
      let offsetWithoutPadding = this.offsetValue;
      if (Object.hasOwn(this, "_padding") && this._padding != null)
        offsetWithoutPadding -= this._padding;
      if (offsetWithoutPadding < 0) offsetWithoutPadding = 0;

      return fixDiv(offsetWithoutPadding, this.limitValue) + 1;
    } catch (e) {
      if (!(e instanceof ZeroDivisionError)) throw e;
      throw new ZeroPerPageOperation("Current page was incalculable. Perhaps you called .per(0)?");
    }
  },

  currentPerPage(this: PageScopeHost): number {
    Kaminari.deprecator().warn(
      "#currentPerPage is deprecated and will be removed in the next major " +
        "version. Please use #limitValue instead.",
    );

    return this.limitValue;
  },

  async nextPage(this: PageScopeHost): Promise<number | null> {
    return (await this.isLastPage()) || (await this.isOutOfRange()) ? null : this.currentPage() + 1;
  },

  async prevPage(this: PageScopeHost): Promise<number | null> {
    return this.isFirstPage() || (await this.isOutOfRange()) ? null : this.currentPage() - 1;
  },

  isFirstPage(this: PageScopeHost): boolean {
    return this.currentPage() === 1;
  },

  async isLastPage(this: PageScopeHost): Promise<boolean> {
    return this.currentPage() === (await this.totalPages());
  },

  async isOutOfRange(this: PageScopeHost): Promise<boolean> {
    return this.currentPage() > (await this.totalPages());
  },

  isPaginated(this: PageScopeHost): boolean {
    return isPresent(this.limitValue);
  },

  /** @internal */
  limitAndOffset(this: PageScopeHost, newLimit: number, newOffset: number): PageScopeHost {
    return this.limit(newLimit).offset(newOffset);
  },
};
