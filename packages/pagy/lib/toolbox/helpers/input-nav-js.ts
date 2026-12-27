import { TopLevel, rbFSend } from "@blazetrails/ruby-compat/object";

import type { NumericHelpers, Options, Pagy } from "../../pagy.js";

export function inputNavJs(
  this: Pagy & NumericHelpers,
  style: string | Options | null = null,
  options: Options = {},
): string {
  if (style != null && (style as unknown) !== false && typeof style !== "string") {
    options = style;
    style = null;
  }
  if (style != null && (style as unknown) !== false && style !== "pagy") {
    return rbFSend(this, `${style}InputNavJs`, options) as string;
  }

  const aLambda = this.aLambda(options);

  const input =
    `<input name="page" type="number" min="1" max="${this._last}" value="${this._page}" aria-current="page" ` +
    `style="text-align: center; width: ${String(this._page).length + 1}rem; padding: 0;">${TopLevel.Pagy!.A_TAG}`;

  const html = `${this.previousTag(aLambda)}<label>${TopLevel.Pagy!.I18n.translate(
    "pagy.input_nav_js",
    {
      page_input: input,
      pages: this._last,
    },
  )}</label>${this.nextTag(aLambda)}`;

  return this.wrapInputNavJs(html, "pagy input-nav-js", options);
}
