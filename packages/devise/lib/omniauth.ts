import "@blazetrails/omniauth";
import { Autoload, camelize, constantize, extend } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Mapping } from "./mapping.js";
import { Devise } from "./namespaces.js";
import { Config, StrategyNotFound } from "./omniauth/config.js";

type Env = Record<string, unknown>;
type ActionHost = { action(name: string): { call(env: Env): unknown } };

TopLevel.OmniAuth!.config().pathPrefix = null;

TopLevel.OmniAuth!.config().onFailure((env: Env) => {
  env["devise.mapping"] = Mapping.findByPathBang(env["PATH_INFO"] as string, "path");
  const controllerName = camelize(
    (env["devise.mapping"] as Mapping).controllers.get("omniauthCallbacks")!,
  );
  const controllerKlass = constantize(`${controllerName}Controller`) as unknown as ActionHost;
  return controllerKlass.action("failure").call(env);
});

Devise.OmniAuth = constSet(
  Devise,
  "OmniAuth",
  extend({ name: "Devise::OmniAuth", loadPath: {} }, Autoload),
);
Devise.OmniAuth.autoload("Config", "devise/omniauth/config");
Devise.OmniAuth.loadPath["devise/omniauth/config"] = () => import("./omniauth/config.js");
Devise.OmniAuth.autoload("UrlHelpers", "devise/omniauth/url_helpers");

Devise.OmniAuth.StrategyNotFound = StrategyNotFound;
Devise.OmniAuth.Config = Config;
