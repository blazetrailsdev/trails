import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { NumericHelpers, Pagy } from "../../pagy.js";

export function infoTag(
  this: Pagy & NumericHelpers,
  {
    id = null,
    itemName = null,
  }: { id?: string | false | null; itemName?: string | false | null } = {},
): string {
  let i18nKey: string;
  if (this._count == null) {
    i18nKey = "pagy.info_tag.no_count";
  } else if (this._count === 0) {
    i18nKey = "pagy.info_tag.no_items";
  } else if (this._in === this._count) {
    i18nKey = "pagy.info_tag.single_page";
  } else {
    i18nKey = "pagy.info_tag.multiple_pages";
  }

  const infoData =
    this._count == null
      ? { page: this._page, pages: this._last }
      : {
          item_name:
            itemName != null && itemName !== false
              ? itemName
              : TopLevel.Pagy!.I18n.translate("pagy.item_name", { count: this._count }),
          count: this._count,
          from: this._from,
          to: this._to,
        };

  return `<span${id != null && id !== false ? ` id="${id}"` : ""} class="pagy info">${TopLevel.Pagy!.I18n.translate(i18nKey, infoData)}</span>`;
}
