import { TopLevel, rbFSend, rbInspect } from "@blazetrails/ruby-compat/object";

import { InternalError } from "../../classes/exceptions.js";
import type { NumericHelpers, Options, Pagy } from "../../pagy.js";

export function seriesNav(
  this: Pagy & NumericHelpers,
  style: string | Options | null = null,
  options: Options = {},
): string {
  if (style != null && (style as unknown) !== false && typeof style !== "string") {
    options = style;
    style = null;
  }
  if (style != null && (style as unknown) !== false && style !== "pagy") {
    return rbFSend(this, `${style}SeriesNav`, options) as string;
  }

  const aLambda = this.aLambda(options);

  let html = this.previousTag(aLambda);
  for (const item of this.series(options)) {
    if (Number.isInteger(item)) {
      html += aLambda(item);
    } else if (typeof item === "string" && item !== "gap") {
      html += `<a role="link" aria-disabled="true" aria-current="page">${this.pageLabel(item)}</a>`;
    } else if (item === "gap") {
      html += `<a role="separator" aria-disabled="true">${TopLevel.Pagy!.I18n.translate("pagy.gap")}</a>`;
    } else {
      throw new InternalError(
        `expected item types in series to be Integer, String or :gap; got ${rbInspect(item)}`,
      );
    }
  }
  html += this.nextTag(aLambda);

  return this.wrapSeriesNav(html, "pagy series-nav", options);
}
