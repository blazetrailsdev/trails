import { Devise } from "@blazetrails/devise";
import { OmniAuth } from "@blazetrails/omniauth";
import { env } from "@blazetrails/ruby-compat/process-adapter";
import { Trails } from "@blazetrails/trailties";
import { EVERYTHING_PATH_PREFIX as pathPrefix } from "../everything-providers.ts";

/** The everything account's providers. One with no keys is not loaded, and gets no button. */
if (!Trails.env.isProduction()) {
  OmniAuth.config().addCamelization("everything_developer", "Developer");
  Devise.omniauth("everything_developer", {
    name: "everything_developer",
    pathPrefix,
    strategyClass: OmniAuth.Strategies.Developer,
  });
}

if (env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET) {
  await import("@blazetrails/omniauth-github");
  Devise.omniauth("github", env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET, {
    scope: "user:email",
    pathPrefix,
  });
}

if (env.GITLAB_APPLICATION_ID && env.GITLAB_SECRET) {
  await import("@blazetrails/omniauth-gitlab");
  Devise.omniauth("gitlab", env.GITLAB_APPLICATION_ID, env.GITLAB_SECRET, {
    scope: "read_user",
    pathPrefix,
  });
}

if (env.FACEBOOK_APP_ID && env.FACEBOOK_APP_SECRET) {
  await import("@blazetrails/omniauth-facebook");
  Devise.omniauth("facebook", env.FACEBOOK_APP_ID, env.FACEBOOK_APP_SECRET, {
    scope: "email",
    infoFields: "name,email",
    pathPrefix,
  });
}
