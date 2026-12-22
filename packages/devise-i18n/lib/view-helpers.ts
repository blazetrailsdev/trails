import * as I18n from "@blazetrails/i18n";
import { DeviseI18n } from "./namespaces.js";

export const ViewHelpers = {
  deviseI18nFixModelNameCase(text: string, { i18nKey }: { i18nKey: string }): string {
    if (i18nKey === "errors.messages.not_saved" && String(I18n.locale()) !== "de")
      return text.toLowerCase();

    return text;
  },
};

DeviseI18n.ViewHelpers = ViewHelpers;
