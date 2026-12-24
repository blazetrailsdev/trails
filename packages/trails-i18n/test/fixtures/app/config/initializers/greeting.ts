import { I18n } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";

if (I18n.availableLocales().includes("ru")) {
  (Trails as { greeting?: unknown }).greeting = I18n.t("datetime.distance_in_words.x_minutes", {
    locale: "ru",
    count: 5,
  });
}
