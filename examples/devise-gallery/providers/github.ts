import { Devise } from "@blazetrails/devise";
import { env } from "@blazetrails/ruby-compat/process-adapter";
import { GitHub } from "./github-strategy.ts";

Devise.setup((config) => {
  config.omniauth("github", env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET, {
    strategyClass: GitHub,
  });
});
