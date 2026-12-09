// Pagy initializer file (43.8.9)
// See https://ddnexus.github.io/pagy/toolbox/configuration/initializer/

import { Pagy } from "@blazetrails/pagy";

// ########### Global Options ################################################################
// See https://ddnexus.github.io/pagy/toolbox/configuration/options/ for details.
// Examples:
//
// Pagy.OPTIONS.limit = 10; // Limit the items per page
// Pagy.OPTIONS.clientLimit = 100; // The client is allowed to request a limit up to 100
// Pagy.OPTIONS.jsonapi = true; // Use JSON:API compliant URLs

Object.freeze(Pagy.OPTIONS);

// ########### JS and CSS Resources ##########################################################
// See https://ddnexus.github.io/pagy/resources/javascript/
// and https://ddnexus.github.io/pagy/resources/stylesheets/ for details.
// Sync example:
//
// if (Trails.env.isDevelopment()) {
//   Pagy.sync("javascript", Trails.root.join("app/javascript"), "pagy.mjs");
//   Pagy.sync("stylesheet", Trails.root.join("app/stylesheets"), "pagy.css");
// }

// ############ Overriding Pagy::I18n Lookup #################################################
// See https://ddnexus.github.io/pagy/resources/i18n/ for details.
// Example for Trails:
//
// Pagy.I18n.pathnames().push(Trails.root.join("config/locales/pagy"));

// ############ I18n Gem Translation #########################################################
// See https://ddnexus.github.io/pagy/resources/i18n/ for details.
//
// await Pagy.translateWithTheSlowerI18nGemBang();

// ############ Calendar Localization for non-en locales ####################################
// See https://ddnexus.github.io/pagy/toolbox/paginators/calendar#localization for details.
//
// await Pagy.Calendar.localizeWithTrailsI18nGem(...yourLocales);
