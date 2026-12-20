import "./constants.generated.js";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { rbFRequire } from "@blazetrails/ruby-compat/load";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { Devise as DeviseModule } from "./namespaces.js";

export { Devise, Getter } from "./devise.js";
export { Delegator } from "./delegator.js";
export { Config, StrategyNotFound } from "./omniauth/config.js";
export { Mapping } from "./mapping.js";
export { Models, MissingAttribute } from "./models.js";
export { Encryptor } from "./encryptor.js";
export { ParameterFilter } from "./parameter-filter.js";
export { ParameterSanitizer } from "./parameter-sanitizer.js";
export { TokenGenerator } from "./token-generator.js";
export { Orm } from "./orm.js";
export { TimeInflector } from "./time-inflector.js";
import "./modules.js";
export { Engine } from "./trails.js";
export { UrlHelpers } from "./controllers/url-helpers.js";
export { StoreLocation } from "./controllers/store-location.js";
export { Helpers, MissingWarden } from "./controllers/helpers.js";
export { ScopedViews } from "./controllers/scoped-views.js";
export { Responder } from "./controllers/responder.js";
import "./orm/active-record.js";
export { Authenticatable } from "./models/authenticatable.js";
export { DatabaseAuthenticatable } from "./models/database-authenticatable.js";
export { Validatable } from "./models/validatable.js";
export { Confirmable } from "./models/confirmable.js";
export { Lockable } from "./models/lockable.js";
export { Recoverable } from "./models/recoverable.js";
export { Registerable } from "./models/registerable.js";
export { Rememberable } from "./models/rememberable.js";
export { Timeoutable } from "./models/timeoutable.js";
export { Trackable } from "./models/trackable.js";
export { Omniauthable } from "./models/omniauthable.js";
export { VERSION } from "./version.js";

try {
  await rbFRequire(DeviseModule.loadPath, "devise/omniauth");
} catch (e) {
  if (!String(e).includes("Cannot find package '@blazetrails/omniauth'")) throw e;
  Object.defineProperty(DeviseModule, "OmniAuth", {
    configurable: true,
    get() {
      warn(
        "Could not load 'omniauth'. Please ensure you have the omniauth gem >= 1.0.0 installed and listed in your Gemfile.",
      );
      throw new LoadError(String(e));
    },
  });
}
