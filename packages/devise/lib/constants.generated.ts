import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./controllers/helpers.js";
import * as m1 from "./controllers/rememberable.js";
import * as m2 from "./controllers/responder.js";
import * as m3 from "./controllers/scoped-views.js";
import * as m4 from "./controllers/sign-in-out.js";
import * as m5 from "./controllers/store-location.js";
import * as m6 from "./controllers/url-helpers.js";
import * as m7 from "./delegator.js";
import * as m8 from "./devise.js";
import * as m9 from "./encryptor.js";
import * as m10 from "./hooks/proxy.js";
import * as m11 from "./mapping.js";
import * as m12 from "./models.js";
import * as m13 from "./models/authenticatable.js";
import * as m14 from "./models/confirmable.js";
import * as m15 from "./models/database-authenticatable.js";
import * as m16 from "./models/lockable.js";
import * as m17 from "./models/omniauthable.js";
import * as m18 from "./models/recoverable.js";
import * as m19 from "./models/registerable.js";
import * as m20 from "./models/rememberable.js";
import * as m21 from "./models/timeoutable.js";
import * as m22 from "./models/trackable.js";
import * as m23 from "./models/validatable.js";
import * as m24 from "./omniauth/config.js";
import * as m25 from "./omniauth/url-helpers.js";
import * as m26 from "./orm.js";
import * as m27 from "./parameter-filter.js";
import * as m28 from "./parameter-sanitizer.js";
import * as m29 from "./strategies/authenticatable.js";
import * as m30 from "./strategies/base.js";
import * as m31 from "./strategies/database-authenticatable.js";
import * as m32 from "./strategies/rememberable.js";
import * as m33 from "./time-inflector.js";
import * as m34 from "./token-generator.js";
import * as m35 from "./trails.js";
import * as m36 from "./trails/routes.js";

defineConstants([
  [() => m0, "Helpers", "Devise::Controllers::Helpers"],
  [() => m0, "ClassMethods", "Devise::Controllers::Helpers::ClassMethods"],
  [() => m1, "Rememberable", "Devise::Controllers::Rememberable"],
  [() => m2, "Responder", "Devise::Controllers::Responder"],
  [() => m3, "ScopedViews", "Devise::Controllers::ScopedViews"],
  [() => m3, "ClassMethods", "Devise::Controllers::ScopedViews::ClassMethods"],
  [() => m4, "SignInOut", "Devise::Controllers::SignInOut"],
  [() => m5, "StoreLocation", "Devise::Controllers::StoreLocation"],
  [() => m6, "UrlHelpers", "Devise::Controllers::UrlHelpers"],
  [() => m7, "Delegator", "Devise::Delegator"],
  [() => m9, "Encryptor", "Devise::Encryptor"],
  [() => m35, "Engine", "Devise::Engine"],
  [() => m8, "Getter", "Devise::Getter"],
  [() => m10, "Proxy", "Devise::Hooks::Proxy"],
  [() => m11, "Mapping", "Devise::Mapping"],
  [() => m0, "MissingWarden", "Devise::MissingWarden"],
  [() => m12, "Models", "Devise::Models"],
  [() => m13, "Authenticatable", "Devise::Models::Authenticatable"],
  [() => m13, "ClassMethods", "Devise::Models::Authenticatable::ClassMethods"],
  [() => m14, "Confirmable", "Devise::Models::Confirmable"],
  [() => m14, "ClassMethods", "Devise::Models::Confirmable::ClassMethods"],
  [() => m15, "DatabaseAuthenticatable", "Devise::Models::DatabaseAuthenticatable"],
  [() => m15, "ClassMethods", "Devise::Models::DatabaseAuthenticatable::ClassMethods"],
  [() => m16, "Lockable", "Devise::Models::Lockable"],
  [() => m16, "ClassMethods", "Devise::Models::Lockable::ClassMethods"],
  [() => m12, "MissingAttribute", "Devise::Models::MissingAttribute"],
  [() => m17, "Omniauthable", "Devise::Models::Omniauthable"],
  [() => m17, "ClassMethods", "Devise::Models::Omniauthable::ClassMethods"],
  [() => m18, "Recoverable", "Devise::Models::Recoverable"],
  [() => m18, "ClassMethods", "Devise::Models::Recoverable::ClassMethods"],
  [() => m19, "Registerable", "Devise::Models::Registerable"],
  [() => m19, "ClassMethods", "Devise::Models::Registerable::ClassMethods"],
  [() => m20, "Rememberable", "Devise::Models::Rememberable"],
  [() => m20, "ClassMethods", "Devise::Models::Rememberable::ClassMethods"],
  [() => m21, "Timeoutable", "Devise::Models::Timeoutable"],
  [() => m21, "ClassMethods", "Devise::Models::Timeoutable::ClassMethods"],
  [() => m22, "Trackable", "Devise::Models::Trackable"],
  [() => m23, "Validatable", "Devise::Models::Validatable"],
  [() => m23, "ClassMethods", "Devise::Models::Validatable::ClassMethods"],
  [() => m24, "Config", "Devise::OmniAuth::Config"],
  [() => m24, "StrategyNotFound", "Devise::OmniAuth::StrategyNotFound"],
  [() => m25, "UrlHelpers", "Devise::OmniAuth::UrlHelpers"],
  [() => m26, "Orm", "Devise::Orm"],
  [() => m26, "DirtyTrackingActiveRecordMethods", "Devise::Orm::DirtyTrackingActiveRecordMethods"],
  [() => m26, "DirtyTrackingMongoidMethods", "Devise::Orm::DirtyTrackingMongoidMethods"],
  [() => m27, "ParameterFilter", "Devise::ParameterFilter"],
  [() => m28, "ParameterSanitizer", "Devise::ParameterSanitizer"],
  [() => m36, "RouteSet", "Devise::RouteSet"],
  [() => m29, "Authenticatable", "Devise::Strategies::Authenticatable"],
  [() => m30, "Base", "Devise::Strategies::Base"],
  [() => m31, "DatabaseAuthenticatable", "Devise::Strategies::DatabaseAuthenticatable"],
  [() => m32, "Rememberable", "Devise::Strategies::Rememberable"],
  [() => m33, "TimeInflector", "Devise::TimeInflector"],
  [() => m34, "TokenGenerator", "Devise::TokenGenerator"],
]);
