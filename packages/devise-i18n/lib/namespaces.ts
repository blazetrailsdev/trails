import { Devise } from "@blazetrails/devise/namespaces.js";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

/** @noRailsEquivalent PERMANENT */
export interface DeviseI18nNamespace {
  name: string;
  Engine?: typeof import("./trailtie.js").Engine;
  Trailtie?: typeof import("./trailtie.js").Trailtie;
  ViewHelpers?: typeof import("./view-helpers.js").ViewHelpers;
}

export const DeviseI18n = constSet(TopLevel, "DeviseI18n", {
  name: "DeviseI18n",
}) as DeviseI18nNamespace;

/** @noRailsEquivalent PERMANENT */
export interface I18nNamespace {
  name: string;
  LocaleGenerator?: typeof import("./generators/devise/i18n/locale-generator.js").LocaleGenerator;
  ViewsGenerator?: typeof import("./generators/devise/i18n/views-generator.js").ViewsGenerator;
}

declare module "@blazetrails/devise/namespaces.js" {
  interface DeviseNamespace {
    I18n: I18nNamespace;
  }
}

Devise.I18n = constSet(Devise, "I18n", { name: "Devise::I18n" });

export { Devise };
