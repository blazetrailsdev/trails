import { Autoload, TopLevel, extend, type Extended } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";

type AutoloadModule = Autoload.Autoload & Extended<typeof Autoload>;

/** @noRailsEquivalent PERMANENT */
export interface DeviseSecurityNamespace extends AutoloadModule {
  VERSION?: typeof import("./version.js").VERSION;
  Engine?: typeof import("./trails.js").Engine;
  Patches?: typeof import("./patches.js").Patches;
  PasswordComplexityValidator?: typeof import("./validators/password-complexity-validator.js").PasswordComplexityValidator;
  Controllers: AutoloadModule & {
    Helpers?: typeof import("./controllers/helpers.js").Helpers;
  };
}

export const DeviseSecurity = { name: "DeviseSecurity", loadPath: {} } as DeviseSecurityNamespace;
extend(DeviseSecurity, Autoload);
constSet(TopLevel, "DeviseSecurity", DeviseSecurity);

DeviseSecurity.Controllers = constSet(
  DeviseSecurity,
  "Controllers",
  extend({ name: "DeviseSecurity::Controllers", loadPath: {} }, Autoload),
);
