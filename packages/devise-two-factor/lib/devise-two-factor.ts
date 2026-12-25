import "./constants.generated.js";
import "@blazetrails/devise";
import { mattrAccessor } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { LOAD_PATH } from "@blazetrails/ruby-compat/load";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Devise } from "./namespaces.js";
import "./models.js";
import "./strategies.js";
import { VERSION } from "./version.js";

const LIB = File.expandPath(decodeURIComponent(new URL(".", import.meta.url).pathname));
if (!LOAD_PATH.includes(LIB)) LOAD_PATH.push(LIB);

export { TwoFactorAuthenticatable, TwoFactorBackupable } from "./models.js";
export { Devise, VERSION };

export const DeviseTwoFactor = constSet(TopLevel, "DeviseTwoFactor", {
  name: "DeviseTwoFactor",
  VERSION,
});

mattrAccessor.call(Devise, "otpSecretLength");
Devise.otpSecretLength = 20;

mattrAccessor.call(Devise, "otpAllowedDrift");
Devise.otpAllowedDrift = 30;

mattrAccessor.call(Devise, "otpSecretEncryptionKey");
Devise.otpSecretEncryptionKey = null;

mattrAccessor.call(Devise, "otpEncryptedAttributeOptions");
Devise.otpEncryptedAttributeOptions = {};

mattrAccessor.call(Devise, "otpBackupCodeLength");
Devise.otpBackupCodeLength = 16;

mattrAccessor.call(Devise, "otpNumberOfBackupCodes");
Devise.otpNumberOfBackupCodes = 5;

Devise.addModule("twoFactorAuthenticatable", {
  route: "session",
  strategy: true,
  controller: "sessions",
  model: true,
  insertAt: 0,
});

Devise.addModule("twoFactorBackupable", {
  route: "session",
  strategy: true,
  controller: "sessions",
  model: true,
});
