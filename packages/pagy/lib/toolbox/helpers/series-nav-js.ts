import { TopLevel, rbFSend } from "@blazetrails/ruby-compat/object";

import type { NumericHelpers, Options, Pagy } from "../../pagy.js";

export function seriesNavJs(
  this: Pagy & NumericHelpers,
  style: string | Options | null = null,
  options: Options = {},
): string {
  if (style != null && (style as unknown) !== false && typeof style !== "string") {
    options = style;
    style = null;
  }
  if (style != null && (style as unknown) !== false && style !== "pagy") {
    return rbFSend(this, `${style}SeriesNavJs`, options) as string;
  }

  const aLambda = this.aLambda(options);
  const tokens = {
    before: this.previousTag(aLambda),
    anchor: aLambda(TopLevel.Pagy!.PAGE_TOKEN, TopLevel.Pagy!.LABEL_TOKEN),
    current: `<a role="link" aria-current="page" aria-disabled="true">${TopLevel.Pagy!.LABEL_TOKEN}</a>`,
    gap: `<a role="separator" aria-disabled="true">${TopLevel.Pagy!.I18n.translate("pagy.gap")}</a>`,
    after: this.nextTag(aLambda),
  };

  return this.wrapSeriesNavJs(tokens, "pagy series-nav-js", options);
}
