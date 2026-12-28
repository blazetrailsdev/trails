import { Devise } from "@blazetrails/devise";
import "@blazetrails/omniauth-github";
import { env } from "@blazetrails/ruby-compat/process-adapter";

Devise.setup((config) => {
  config.omniauth("github", env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET, {
    scope: "user:email",
  });
});
