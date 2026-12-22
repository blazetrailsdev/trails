import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./controllers/helpers.js";
import * as m1 from "./models/compatibility.js";
import * as m2 from "./models/compatibility/active-record-patch.js";
import * as m3 from "./models/database-authenticatable-patch.js";
import * as m4 from "./models/expirable.js";
import * as m5 from "./models/paranoid-verification.js";
import * as m6 from "./models/password-archivable.js";
import * as m7 from "./models/password-expirable.js";
import * as m8 from "./models/secure-validatable.js";
import * as m9 from "./models/security-questionable.js";
import * as m10 from "./models/session-limitable.js";
import * as m11 from "./patches.js";
import * as m12 from "./patches/controller-captcha.js";
import * as m13 from "./patches/controller-security-question.js";
import * as m14 from "./trails.js";
import * as m15 from "./validators/password-complexity-validator.js";

defineConstants([
  [() => m1, "Compatibility", "Devise::Models::Compatibility"],
  [() => m2, "ActiveRecordPatch", "Devise::Models::Compatibility::ActiveRecordPatch"],
  [() => m2, "NotPersistedError", "Devise::Models::Compatibility::NotPersistedError"],
  [() => m3, "DatabaseAuthenticatablePatch", "Devise::Models::DatabaseAuthenticatablePatch"],
  [() => m4, "Expirable", "Devise::Models::Expirable"],
  [() => m4, "ClassMethods", "Devise::Models::Expirable::ClassMethods"],
  [() => m5, "ParanoidVerification", "Devise::Models::ParanoidVerification"],
  [() => m6, "PasswordArchivable", "Devise::Models::PasswordArchivable"],
  [() => m6, "ClassMethods", "Devise::Models::PasswordArchivable::ClassMethods"],
  [() => m7, "PasswordExpirable", "Devise::Models::PasswordExpirable"],
  [() => m7, "ClassMethods", "Devise::Models::PasswordExpirable::ClassMethods"],
  [() => m8, "SecureValidatable", "Devise::Models::SecureValidatable"],
  [() => m8, "ClassMethods", "Devise::Models::SecureValidatable::ClassMethods"],
  [() => m9, "SecurityQuestionable", "Devise::Models::SecurityQuestionable"],
  [() => m10, "SessionLimitable", "Devise::Models::SessionLimitable"],
  [() => m0, "Helpers", "DeviseSecurity::Controllers::Helpers"],
  [() => m0, "ClassMethods", "DeviseSecurity::Controllers::Helpers::ClassMethods"],
  [
    () => m0,
    "RecoverPasswordCaptcha",
    "DeviseSecurity::Controllers::Helpers::RecoverPasswordCaptcha",
  ],
  [() => m14, "Engine", "DeviseSecurity::Engine"],
  [() => m15, "PasswordComplexityValidator", "DeviseSecurity::PasswordComplexityValidator"],
  [() => m11, "Patches", "DeviseSecurity::Patches"],
  [() => m12, "ControllerCaptcha", "DeviseSecurity::Patches::ControllerCaptcha"],
  [() => m13, "ControllerSecurityQuestion", "DeviseSecurity::Patches::ControllerSecurityQuestion"],
]);
