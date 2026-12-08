import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./delegator.js";
import * as m1 from "./devise.js";
import * as m2 from "./encryptor.js";
import * as m3 from "./mapping.js";
import * as m4 from "./models.js";
import * as m5 from "./orm.js";
import * as m6 from "./parameter-filter.js";
import * as m7 from "./parameter-sanitizer.js";
import * as m8 from "./time-inflector.js";
import * as m9 from "./token-generator.js";

defineConstants([
  [() => m0, "Delegator", "Devise::Delegator"],
  [() => m2, "Encryptor", "Devise::Encryptor"],
  [() => m1, "Getter", "Devise::Getter"],
  [() => m3, "Mapping", "Devise::Mapping"],
  [() => m4, "Models", "Devise::Models"],
  [() => m4, "MissingAttribute", "Devise::Models::MissingAttribute"],
  [() => m5, "Orm", "Devise::Orm"],
  [() => m5, "DirtyTrackingActiveRecordMethods", "Devise::Orm::DirtyTrackingActiveRecordMethods"],
  [() => m5, "DirtyTrackingMongoidMethods", "Devise::Orm::DirtyTrackingMongoidMethods"],
  [() => m6, "ParameterFilter", "Devise::ParameterFilter"],
  [() => m7, "ParameterSanitizer", "Devise::ParameterSanitizer"],
  [() => m8, "TimeInflector", "Devise::TimeInflector"],
  [() => m9, "TokenGenerator", "Devise::TokenGenerator"],
]);
