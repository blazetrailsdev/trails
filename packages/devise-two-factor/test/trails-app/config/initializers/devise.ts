import { Devise } from "@blazetrails/devise";
import "@blazetrails/devise/orm/active-record";

Devise.setup((config) => {
  config.warden((manager) => {
    manager.defaultStrategies({ scope: "user" }).unshift("twoFactorAuthenticatable");
    manager.defaultStrategies({ scope: "user" }).unshift("twoFactorBackupable");
    manager.defaultStrategies({ scope: "admin" }).unshift("twoFactorAuthenticatable");
    manager.defaultStrategies({ scope: "bypass_user" }).unshift("twoFactorAuthenticatable");
  });

  config.mailerSender = "please-change-me-at-config-initializers-devise@example.com";
  config.stretches = 1;
  config.pepper = "3f1c7a";
  config.httpAuthenticatable = true;
  config.maximumAttempts = 4;
  config.signOutVia = "delete";
});
