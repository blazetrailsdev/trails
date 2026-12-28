import { Devise } from "@blazetrails/devise";
import "@blazetrails/omniauth-facebook";
import { env } from "@blazetrails/ruby-compat/process-adapter";

Devise.setup((config) => {
  config.omniauth("facebook", env.FACEBOOK_APP_ID, env.FACEBOOK_APP_SECRET, {
    scope: "email",
    infoFields: "name,email",
  });
});
