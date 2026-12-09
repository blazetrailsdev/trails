import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./controllers/rememberable.js";
import * as m1 from "./controllers/sign-in-out.js";
import * as m2 from "./delegator.js";
import * as m3 from "./devise.js";
import * as m4 from "./encryptor.js";
import * as m5 from "./hooks/proxy.js";
import * as m6 from "./mapping.js";
import * as m7 from "./models.js";
import * as m8 from "./models/authenticatable.js";
import * as m9 from "./models/confirmable.js";
import * as m10 from "./models/database-authenticatable.js";
import * as m11 from "./models/lockable.js";
import * as m12 from "./models/omniauthable.js";
import * as m13 from "./models/recoverable.js";
import * as m14 from "./models/registerable.js";
import * as m15 from "./models/rememberable.js";
import * as m16 from "./models/timeoutable.js";
import * as m17 from "./models/trackable.js";
import * as m18 from "./models/validatable.js";
import * as m19 from "./orm.js";
import * as m20 from "./parameter-filter.js";
import * as m21 from "./parameter-sanitizer.js";
import * as m22 from "./strategies/authenticatable.js";
import * as m23 from "./strategies/base.js";
import * as m24 from "./strategies/database-authenticatable.js";
import * as m25 from "./strategies/rememberable.js";
import * as m26 from "./time-inflector.js";
import * as m27 from "./token-generator.js";

defineConstants([
  [() => m0, "Rememberable", "Devise::Controllers::Rememberable"],
  [() => m1, "SignInOut", "Devise::Controllers::SignInOut"],
  [() => m2, "Delegator", "Devise::Delegator"],
  [() => m4, "Encryptor", "Devise::Encryptor"],
  [() => m3, "Getter", "Devise::Getter"],
  [() => m5, "Proxy", "Devise::Hooks::Proxy"],
  [() => m6, "Mapping", "Devise::Mapping"],
  [() => m7, "Models", "Devise::Models"],
  [() => m8, "Authenticatable", "Devise::Models::Authenticatable"],
  [() => m8, "ClassMethods", "Devise::Models::Authenticatable::ClassMethods"],
  [() => m9, "Confirmable", "Devise::Models::Confirmable"],
  [() => m9, "ClassMethods", "Devise::Models::Confirmable::ClassMethods"],
  [() => m10, "DatabaseAuthenticatable", "Devise::Models::DatabaseAuthenticatable"],
  [() => m10, "ClassMethods", "Devise::Models::DatabaseAuthenticatable::ClassMethods"],
  [() => m11, "Lockable", "Devise::Models::Lockable"],
  [() => m11, "ClassMethods", "Devise::Models::Lockable::ClassMethods"],
  [() => m7, "MissingAttribute", "Devise::Models::MissingAttribute"],
  [() => m12, "Omniauthable", "Devise::Models::Omniauthable"],
  [() => m12, "ClassMethods", "Devise::Models::Omniauthable::ClassMethods"],
  [() => m13, "Recoverable", "Devise::Models::Recoverable"],
  [() => m13, "ClassMethods", "Devise::Models::Recoverable::ClassMethods"],
  [() => m14, "Registerable", "Devise::Models::Registerable"],
  [() => m14, "ClassMethods", "Devise::Models::Registerable::ClassMethods"],
  [() => m15, "Rememberable", "Devise::Models::Rememberable"],
  [() => m15, "ClassMethods", "Devise::Models::Rememberable::ClassMethods"],
  [() => m16, "Timeoutable", "Devise::Models::Timeoutable"],
  [() => m16, "ClassMethods", "Devise::Models::Timeoutable::ClassMethods"],
  [() => m17, "Trackable", "Devise::Models::Trackable"],
  [() => m18, "Validatable", "Devise::Models::Validatable"],
  [() => m18, "ClassMethods", "Devise::Models::Validatable::ClassMethods"],
  [() => m19, "Orm", "Devise::Orm"],
  [() => m19, "DirtyTrackingActiveRecordMethods", "Devise::Orm::DirtyTrackingActiveRecordMethods"],
  [() => m19, "DirtyTrackingMongoidMethods", "Devise::Orm::DirtyTrackingMongoidMethods"],
  [() => m20, "ParameterFilter", "Devise::ParameterFilter"],
  [() => m21, "ParameterSanitizer", "Devise::ParameterSanitizer"],
  [() => m22, "Authenticatable", "Devise::Strategies::Authenticatable"],
  [() => m23, "Base", "Devise::Strategies::Base"],
  [() => m24, "DatabaseAuthenticatable", "Devise::Strategies::DatabaseAuthenticatable"],
  [() => m25, "Rememberable", "Devise::Strategies::Rememberable"],
  [() => m26, "TimeInflector", "Devise::TimeInflector"],
  [() => m27, "TokenGenerator", "Devise::TokenGenerator"],
]);
