import * as I18nModule from "@blazetrails/i18n";
import { File } from "@blazetrails/ruby-compat/file";
import { runLoadHooks } from "./lazy-load-hooks.js";
import { en } from "./locale/en.js";
import { TopLevel } from "./namespaces.js";

const I18n: typeof I18nModule & { Railtie?: unknown } = { ...I18nModule };

const enPath = File.expandPath(
  "active-support/locale/en.js",
  File.dirname(decodeURIComponent(new URL(import.meta.url).pathname)),
);
I18n.registerLocaleModule(enPath, { en });
I18n.loadPath().push(enPath);

TopLevel.I18n = I18n;

runLoadHooks("i18n", Object);

export { I18n };
export type { LocalizeOptions, TranslateOptions } from "@blazetrails/i18n";
