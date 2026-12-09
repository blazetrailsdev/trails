import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./delegator.js";
import * as m1 from "./devise.js";
import * as m2 from "./encryptor.js";
import * as m3 from "./mapping.js";
import * as m4 from "./models.js";
import * as m5 from "./models/authenticatable.js";
import * as m6 from "./models/confirmable.js";
import * as m7 from "./models/database-authenticatable.js";
import * as m8 from "./models/lockable.js";
import * as m9 from "./models/omniauthable.js";
import * as m10 from "./models/recoverable.js";
import * as m11 from "./models/registerable.js";
import * as m12 from "./models/rememberable.js";
import * as m13 from "./models/timeoutable.js";
import * as m14 from "./models/trackable.js";
import * as m15 from "./models/validatable.js";
import * as m16 from "./orm.js";
import * as m17 from "./parameter-filter.js";
import * as m18 from "./parameter-sanitizer.js";
import * as m19 from "./time-inflector.js";
import * as m20 from "./token-generator.js";

defineConstants([
  [() => m0, "Delegator", "Devise::Delegator"],
  [() => m2, "Encryptor", "Devise::Encryptor"],
  [() => m1, "Getter", "Devise::Getter"],
  [() => m3, "Mapping", "Devise::Mapping"],
  [() => m4, "Models", "Devise::Models"],
  [() => m5, "Authenticatable", "Devise::Models::Authenticatable"],
  [() => m5, "ClassMethods", "Devise::Models::Authenticatable::ClassMethods"],
  [() => m6, "Confirmable", "Devise::Models::Confirmable"],
  [() => m6, "ClassMethods", "Devise::Models::Confirmable::ClassMethods"],
  [() => m7, "DatabaseAuthenticatable", "Devise::Models::DatabaseAuthenticatable"],
  [() => m7, "ClassMethods", "Devise::Models::DatabaseAuthenticatable::ClassMethods"],
  [() => m8, "Lockable", "Devise::Models::Lockable"],
  [() => m8, "ClassMethods", "Devise::Models::Lockable::ClassMethods"],
  [() => m4, "MissingAttribute", "Devise::Models::MissingAttribute"],
  [() => m9, "Omniauthable", "Devise::Models::Omniauthable"],
  [() => m9, "ClassMethods", "Devise::Models::Omniauthable::ClassMethods"],
  [() => m10, "Recoverable", "Devise::Models::Recoverable"],
  [() => m10, "ClassMethods", "Devise::Models::Recoverable::ClassMethods"],
  [() => m11, "Registerable", "Devise::Models::Registerable"],
  [() => m11, "ClassMethods", "Devise::Models::Registerable::ClassMethods"],
  [() => m12, "Rememberable", "Devise::Models::Rememberable"],
  [() => m12, "ClassMethods", "Devise::Models::Rememberable::ClassMethods"],
  [() => m13, "Timeoutable", "Devise::Models::Timeoutable"],
  [() => m13, "ClassMethods", "Devise::Models::Timeoutable::ClassMethods"],
  [() => m14, "Trackable", "Devise::Models::Trackable"],
  [() => m15, "Validatable", "Devise::Models::Validatable"],
  [() => m15, "ClassMethods", "Devise::Models::Validatable::ClassMethods"],
  [() => m16, "Orm", "Devise::Orm"],
  [() => m16, "DirtyTrackingActiveRecordMethods", "Devise::Orm::DirtyTrackingActiveRecordMethods"],
  [() => m16, "DirtyTrackingMongoidMethods", "Devise::Orm::DirtyTrackingMongoidMethods"],
  [() => m17, "ParameterFilter", "Devise::ParameterFilter"],
  [() => m18, "ParameterSanitizer", "Devise::ParameterSanitizer"],
  [() => m19, "TimeInflector", "Devise::TimeInflector"],
  [() => m20, "TokenGenerator", "Devise::TokenGenerator"],
]);
