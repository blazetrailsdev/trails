import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./models/two-factor-authenticatable.js";
import * as m1 from "./models/two-factor-backupable.js";
import * as m2 from "./strategies/two-factor-authenticatable.js";
import * as m3 from "./strategies/two-factor-backupable.js";

defineConstants([
  [() => m0, "TwoFactorAuthenticatable", "Devise::Models::TwoFactorAuthenticatable"],
  [() => m0, "ClassMethods", "Devise::Models::TwoFactorAuthenticatable::ClassMethods"],
  [() => m1, "TwoFactorBackupable", "Devise::Models::TwoFactorBackupable"],
  [() => m1, "ClassMethods", "Devise::Models::TwoFactorBackupable::ClassMethods"],
  [() => m2, "TwoFactorAuthenticatable", "Devise::Strategies::TwoFactorAuthenticatable"],
  [() => m3, "TwoFactorBackupable", "Devise::Strategies::TwoFactorBackupable"],
]);
