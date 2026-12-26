import { I18n, onLoad } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { ActiveRecord } from "./integrations/active-record.js";
import { en } from "./integrations/active-record/locale.js";

onLoad("i18n", () => {
  const path = File.expandPath(
    "integrations/active-record/locale.js",
    File.dirname(decodeURIComponent(new URL(import.meta.url).pathname)),
  );
  I18n.registerLocaleModule(path, { en });
  I18n.loadPath().push(path);
});

export { ActiveRecord };
export { DirectStateAssignment, PendingStateEvent } from "./integrations/active-record/errors.js";
