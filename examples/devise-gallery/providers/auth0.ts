import { Devise } from "@blazetrails/devise";
import "@blazetrails/omniauth-auth0";
import { env } from "@blazetrails/ruby-compat/process-adapter";

Devise.setup((config) => {
  config.omniauth("auth0", env.AUTH0_CLIENT_ID, env.AUTH0_CLIENT_SECRET, env.AUTH0_DOMAIN, {
    authorizeParams: { scope: "openid profile email" },
  });
});
