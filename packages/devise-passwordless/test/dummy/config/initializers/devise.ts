import { hours } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import "@blazetrails/devise-passwordless";
import "@blazetrails/devise/orm/active-record";
import { Range } from "@blazetrails/ruby-compat/range";
import { Trails } from "@blazetrails/trailties";

Devise.setup((config) => {
  config.mailerSender = "please-change-me-at-config-initializers-devise@example.com";

  config.caseInsensitiveKeys = ["email"];

  config.stripWhitespaceKeys = ["email"];

  config.skipSessionStorage = ["httpAuth"];

  config.stretches = Trails.env.isTest() ? 1 : 12;

  config.reconfirmable = true;

  config.expireAllRememberMeOnSignOut = true;

  config.passwordLength = new Range(6, 128);
  config.emailRegexp = /^[^@\s]+@[^@\s]+$/;

  config.resetPasswordWithin = hours(6);

  config.scopedViews = true;

  config.signOutVia = "delete";

  config.responder.errorStatus = ":unprocessable_entity";
  config.responder.redirectStatus = ":see_other";

  config.mailer = "Devise::Passwordless::Mailer";

  config.passwordlessTokenizer = "SignedGlobalIDTokenizer";
});
