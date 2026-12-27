import { Devise } from "@blazetrails/devise";
import { OpenID } from "@blazetrails/omniauth-openid";

Devise.setup((config) => {
  config.omniauth("steam", {
    strategyClass: OpenID,
    name: "steam",
    identifier: "https://steamcommunity.com/openid",
  });
});
