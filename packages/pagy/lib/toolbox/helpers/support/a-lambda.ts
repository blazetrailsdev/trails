import { TopLevel } from "@blazetrails/ruby-compat/object";
import { CGI } from "@blazetrails/ruby-compat/cgi";
import { toI } from "@blazetrails/ruby-compat/numeric";

import type { Options, Pagy } from "../../../pagy.js";

interface ALambdaOptions {
  classes?: string | null;
  ariaLabel?: string | null;
}

export type ALambda = (
  page: unknown,
  text?: string | ALambdaOptions,
  options?: ALambdaOptions,
) => string;

interface CalendarHost {
  localize(time: unknown, options: Options): string;
  startingTimeFor(page: number): unknown;
}

/** @internal */
export function pageLabel(this: Pagy, page: unknown, options: Options = {}): string {
  if (!this.isCalendar()) return String(page);

  options = { ...options };
  if (options.format == null || options.format === false) options.format = this._options.format;
  const unit = this as unknown as CalendarHost;
  return unit.localize(unit.startingTimeFor(toI(page) as number), options);
}

/** @internal */
export function aLambda(this: Pagy, options: Options = {}): ALambda {
  const { anchorString = this._options.anchorString, ...rest } = options;
  const tag = `<a href="${CGI.escapeHTML(this.composePageUrl(TopLevel.Pagy!.PAGE_TOKEN, rest))}"${
    anchorString != null && anchorString !== false ? ` ${anchorString as string}` : ""
  }`;
  const at = tag.indexOf(String(TopLevel.Pagy!.PAGE_TOKEN));
  const [left, right] =
    at < 0 ? [tag, ""] : [tag.slice(0, at), tag.slice(at + TopLevel.Pagy!.PAGE_TOKEN.length)];

  return (page, text, lambdaOptions = {}) => {
    if (typeof text === "object" && text !== null) {
      lambdaOptions = text;
      text = undefined;
    }
    if (text === undefined) text = this.pageLabel(page);
    let { classes = null } = lambdaOptions;
    const { ariaLabel = null } = lambdaOptions;
    let title = "";
    const counts = this._options.counts as number[] | null | undefined;
    if (this.isCalendar() && counts != null && (counts as unknown) !== false) {
      const count = counts[(page as number) - 1];
      if (count === 0) {
        classes =
          classes != null && (classes as unknown) !== false
            ? `${classes} empty-page`
            : "empty-page";
      }
      const infoKey = count === 0 ? "pagy.info_tag.no_items" : "pagy.info_tag.single_page";
      title = ` title="${TopLevel.Pagy!.I18n.translate(infoKey, {
        item_name: TopLevel.Pagy!.I18n.translate("pagy.item_name", { count }),
        count,
      })}"`;
    }

    let rel = "";
    if (page === this._previous) {
      rel = ' rel="prev"';
    } else if (page === this._next) {
      rel = ' rel="next"';
    }

    return `${left}${String(page)}${right}${title}${
      classes != null && (classes as unknown) !== false ? ` class="${classes}"` : ""
    }${rel}${ariaLabel != null && (ariaLabel as unknown) !== false ? ` aria-label="${ariaLabel}"` : ""}>${text}</a>`;
  };
}
