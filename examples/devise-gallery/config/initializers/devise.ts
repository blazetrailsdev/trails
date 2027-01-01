import { weeks } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import { OmniAuth } from "@blazetrails/omniauth";
import { Trails } from "@blazetrails/trailties";
import "@blazetrails/devise/orm/active-record";

Devise.setup((config) => {
  config.warden((manager) => {
    manager.defaultStrategies({ scope: "two_factor_user" }).unshift("twoFactorAuthenticatable");
    manager.defaultStrategies({ scope: "two_factor_user" }).unshift("twoFactorBackupable");
  });

  config.mailerSender = "Devise gallery <gallery@example.com>";
  config.mailer = "Devise::Passwordless::Mailer";
  config.stretches = ["test", "playground"].includes(String(Trails.env)) ? 1 : 12;
  config.sendEmailChangedNotification = true;
  config.sendPasswordChangeNotification = true;
  config.maximumAttempts = 5;
  config.securityQuestionForUnlock = true;
  config.paranoidCodeRegenerateAfterAttempt = 5;
  config.inviteFor = weeks(2);
  config.invitationLimit = 3;
  config.validateOnInvite = true;
  config.resendInvitation = false;
  config.createResourceOnInvitation = true;
  config.scopedViews = true;
  config.signOutAllScopes = false;
  config.responder.errorStatus = ":unprocessable_content";
  config.responder.redirectStatus = ":see_other";
  config.passwordlessTokenizer = "SignedGlobalIDTokenizer";

  if (!Trails.env.isProduction()) {
    config.omniauth("developer");
    config.omniauth("everything_developer", {
      name: "everything_developer",
      pathPrefix: "/everythings/auth",
      strategyClass: OmniAuth.Strategies.Developer,
    });
  }
});
