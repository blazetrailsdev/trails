import { Devise } from "@blazetrails/devise";
import "@blazetrails/omniauth-gitlab";
import { env } from "@blazetrails/ruby-compat/process-adapter";

Devise.setup((config) => {
  config.omniauth("gitlab", env.GITLAB_APPLICATION_ID, env.GITLAB_SECRET, {
    scope: "read_user",
  });
});
