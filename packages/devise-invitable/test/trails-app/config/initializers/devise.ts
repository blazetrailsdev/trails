import { hours } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import "@blazetrails/devise/orm/active-record";
import "@blazetrails/devise-invitable";
import { Trails } from "@blazetrails/trailties";

Devise.setup((config) => {
  config.secretKey =
    "e5151770530bba4c845256482be72bf598f723bebc057f4b8c15a7e63d7ffb61e7b8a0615e92a78127498ac509c43589b39bd13df397a4a2a7b3796c836e6ef8";

  config.mailerSender = "please-change-me-at-config-initializers-devise@example.com";

  config.caseInsensitiveKeys = ["email"];

  config.stripWhitespaceKeys = ["email"];

  config.skipSessionStorage = ["httpAuth"];

  config.stretches = Trails.env.isTest() ? 1 : 10;

  config.invitedByCounterCache = "invitations_count";

  config.reconfirmable = true;

  config.emailRegexp = /^[^@\s]+@[^@\s]+$/;

  config.resetPasswordWithin = hours(6);

  config.signOutVia = "delete";
});
