import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { NumericHelpers, Options, Pagy } from "../../../pagy.js";

/** @internal */
export function bulmaInputNavJs(this: Pagy & NumericHelpers, options: Options = {}): string {
  const { classes = "pagination", ...rest } = options as Options & { classes?: string };
  const aLambda = this.aLambda(rest);

  const input =
    `<input name="page" type="number" min="1" max="${this._last}" value="${this._page}" aria-current="page"` +
    `style="text-align: center; width: ${String(this._page).length + 1}rem; line-height: 1.2rem; ` +
    `border: none; border-radius: .25rem; padding: .0625rem; color: white; ` +
    `background-color: #485fc7;">${TopLevel.Pagy!.A_TAG}`;

  const html = `<ul class="pagination-list">${this.bulmaHtmlFor(
    "previous",
    aLambda,
  )}<li class="pagination-link"><label>${TopLevel.Pagy!.I18n.translate("pagy.input_nav_js", {
    page_input: input,
    pages: this._last,
  })}</label></li>${this.bulmaHtmlFor("next", aLambda)}</ul>`;

  return this.wrapInputNavJs(html, `pagy-bulma input-nav-js ${classes}`, rest);
}
