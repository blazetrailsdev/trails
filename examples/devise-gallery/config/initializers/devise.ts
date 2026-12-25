import { Devise } from "@blazetrails/devise";
import { Trails } from "@blazetrails/trailties";
import "@blazetrails/devise/orm/active-record";

Devise.setup((config) => {
  // Devise has no default sender, and its messages need one.
  config.mailerSender = "Devise gallery <gallery@example.com>";

  // Devise's own mailer cannot send magic links. This one extends it, so it sends the rest too.
  config.mailer = "Devise::Passwordless::Mailer";

  // Signing out of one account type leaves the others signed in.
  config.signOutAllScopes = false;

  // Tests hash many passwords, and need no strong hash.
  if (Trails.env.isTest()) config.stretches = 1;

  // A form with errors answers 422, not 200.
  config.responder.errorStatus = ":unprocessable_content";

  // A redirect after a PUT or DELETE answers 303, so that it is followed with a GET.
  config.responder.redirectStatus = ":see_other";
});
