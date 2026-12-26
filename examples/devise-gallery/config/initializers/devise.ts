import { Devise } from "@blazetrails/devise";
import { Trails } from "@blazetrails/trailties";
import "@blazetrails/devise/orm/active-record";

Devise.setup((config) => {
  config.mailerSender = "Devise gallery <gallery@example.com>";
  config.mailer = "Devise::Passwordless::Mailer";
  config.stretches = ["test", "playground"].includes(String(Trails.env)) ? 1 : 12;
  config.sendEmailChangedNotification = true;
  config.sendPasswordChangeNotification = true;
  config.maximumAttempts = 5;
  config.signOutAllScopes = false;
  config.responder.errorStatus = ":unprocessable_content";
  config.responder.redirectStatus = ":see_other";
  config.passwordlessTokenizer = "SignedGlobalIDTokenizer";
});
