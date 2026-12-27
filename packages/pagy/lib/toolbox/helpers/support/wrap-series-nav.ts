import type { Options, Pagy } from "../../../pagy.js";

/** @internal */
export function wrapSeriesNav(
  this: Pagy,
  html: string,
  navClasses: string,
  options: Options = {},
): string {
  const { id = null, ariaLabel = null } = options as {
    id?: string | false | null;
    ariaLabel?: string | false | null;
  };
  const data = this.isKeynav() ? ` ${this.dataPagyAttribute("k", this._update)}` : "";
  return `<nav${id != null && id !== false ? ` id="${id}"` : ""} class="${navClasses}" ${this.navAriaLabelAttribute(
    {
      ariaLabel,
    },
  )}${data}>${html}</nav>`;
}
