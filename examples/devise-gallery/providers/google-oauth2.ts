import { Devise } from "@blazetrails/devise";
import "@blazetrails/omniauth-google-oauth2";
import { env } from "@blazetrails/ruby-compat/process-adapter";

Devise.setup((config) => {
  config.omniauth("google_oauth2", env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, {
    scope: "email,profile",
  });
});
