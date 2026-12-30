import { Autoload, TopLevel, extend, type Extended } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";

type AutoloadModule = Autoload.Autoload & Extended<typeof Autoload>;

/** @noRailsEquivalent PERMANENT */
export type * from "./omniauth.js";

export interface DeviseModels {
  Authenticatable?: typeof import("./models/authenticatable.js").Authenticatable;
  DatabaseAuthenticatable?: typeof import("./models/database-authenticatable.js").DatabaseAuthenticatable;
  Validatable?: typeof import("./models/validatable.js").Validatable;
  Confirmable?: typeof import("./models/confirmable.js").Confirmable;
  Lockable?: typeof import("./models/lockable.js").Lockable;
  Recoverable?: typeof import("./models/recoverable.js").Recoverable;
  Registerable?: typeof import("./models/registerable.js").Registerable;
  Rememberable?: typeof import("./models/rememberable.js").Rememberable;
  Timeoutable?: typeof import("./models/timeoutable.js").Timeoutable;
  Trackable?: typeof import("./models/trackable.js").Trackable;
  Omniauthable?: typeof import("./models/omniauthable.js").Omniauthable;
}

/** @noRailsEquivalent PERMANENT */
export interface DeviseNamespace extends AutoloadModule {
  Delegator?: typeof import("./delegator.js").Delegator;
  Getter?: typeof import("./devise.js").Getter;
  Orm?: typeof import("./orm.js").Orm;
  TimeInflector?: typeof import("./time-inflector.js").TimeInflector;
  Encryptor?: typeof import("./encryptor.js").Encryptor;
  ParameterFilter?: typeof import("./parameter-filter.js").ParameterFilter;
  ParameterSanitizer?: typeof import("./parameter-sanitizer.js").ParameterSanitizer;
  TokenGenerator?: typeof import("./token-generator.js").TokenGenerator;
  FailureApp?: unknown;
  MissingWarden?: typeof import("./controllers/helpers.js").MissingWarden;
  RouteSet?: typeof import("./trails/routes.js").RouteSet;
  Engine?: typeof import("./trails.js").Engine;
  OmniAuth?: AutoloadModule & {
    Config?: typeof import("./omniauth/config.js").Config;
    StrategyNotFound?: typeof import("./omniauth/config.js").StrategyNotFound;
    UrlHelpers?: typeof import("./omniauth/url-helpers.js").UrlHelpers;
  };
  Mapping?: typeof import("./mapping.js").Mapping;
  SessionsController?: typeof import("./app/controllers/devise/sessions-controller.js").SessionsController;
  PasswordsController?: typeof import("./app/controllers/devise/passwords-controller.js").PasswordsController;
  ConfirmationsController?: typeof import("./app/controllers/devise/confirmations-controller.js").ConfirmationsController;
  OmniauthCallbacksController?: typeof import("./app/controllers/devise/omniauth-callbacks-controller.js").OmniauthCallbacksController;
  UnlocksController?: typeof import("./app/controllers/devise/unlocks-controller.js").UnlocksController;
  RegistrationsController?: typeof import("./app/controllers/devise/registrations-controller.js").RegistrationsController;
  Models?: typeof import("./models.js").Models & Extended<typeof Autoload> & DeviseModels;
  Controllers: AutoloadModule & {
    Rememberable?: typeof import("./controllers/rememberable.js").Rememberable;
    SignInOut?: typeof import("./controllers/sign-in-out.js").SignInOut;
    Helpers?: typeof import("./controllers/helpers.js").Helpers;
    StoreLocation?: typeof import("./controllers/store-location.js").StoreLocation;
    ScopedViews?: typeof import("./controllers/scoped-views.js").ScopedViews;
    Responder?: typeof import("./controllers/responder.js").Responder;
    UrlHelpers?: typeof import("./controllers/url-helpers.js").UrlHelpers;
  };
  Hooks: AutoloadModule & { Proxy?: typeof import("./hooks/proxy.js").Proxy };
  Mailers: AutoloadModule & { Helpers?: typeof import("./mailers/helpers.js").Helpers };
  Mailer?: typeof import("./app/mailers/devise/mailer.js").Mailer;
  Strategies: AutoloadModule & {
    Base?: typeof import("./strategies/base.js").Base;
    Authenticatable?: typeof import("./strategies/authenticatable.js").Authenticatable;
    DatabaseAuthenticatable?: typeof import("./strategies/database-authenticatable.js").DatabaseAuthenticatable;
    Rememberable?: typeof import("./strategies/rememberable.js").Rememberable;
  };
  Test: AutoloadModule & {
    ControllerHelpers?: typeof import("./test/controller-helpers.js").ControllerHelpers;
    IntegrationHelpers?: typeof import("./test/integration-helpers.js").IntegrationHelpers;
  };
}

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    Devise?: DeviseNamespace;
  }
}

export const Devise = { name: "Devise", loadPath: {} } as DeviseNamespace;
extend(Devise, Autoload);
constSet(TopLevel, "Devise", Devise);

Devise.Controllers = constSet(
  Devise,
  "Controllers",
  extend({ name: "Devise::Controllers", loadPath: {} }, Autoload),
);
Devise.Hooks = constSet(Devise, "Hooks", extend({ name: "Devise::Hooks", loadPath: {} }, Autoload));
Devise.Mailers = constSet(
  Devise,
  "Mailers",
  extend({ name: "Devise::Mailers", loadPath: {} }, Autoload),
);
Devise.Strategies = constSet(
  Devise,
  "Strategies",
  extend({ name: "Devise::Strategies", loadPath: {} }, Autoload),
);
Devise.OmniAuth = constSet(
  Devise,
  "OmniAuth",
  extend({ name: "Devise::OmniAuth", loadPath: {} }, Autoload),
);
Devise.Test = constSet(Devise, "Test", extend({ name: "Devise::Test", loadPath: {} }, Autoload));
