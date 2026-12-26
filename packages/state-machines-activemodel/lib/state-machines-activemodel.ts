import { I18n, onLoad } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { ActiveModel } from "./integrations/active-model.js";
import { en } from "./integrations/active-model/locale.js";

onLoad("i18n", () => {
  const path = File.expandPath(
    "integrations/active-model/locale.js",
    File.dirname(decodeURIComponent(new URL(import.meta.url).pathname)),
  );
  I18n.registerLocaleModule(path, { en });
  I18n.loadPath().push(path);
});

export { ActiveModel };
