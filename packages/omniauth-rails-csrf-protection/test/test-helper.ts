import "../../actionview/test/support/setup-compile-template.js";
import "../../nokogiri/test/support/setup-extension.js";
import "@blazetrails/activesupport/testing/autorun";
import { ActionController } from "@blazetrails/actionpack";
import { OmniAuth } from "@blazetrails/omniauth";
import { Builder } from "@blazetrails/omniauth/builder";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Logger } from "@blazetrails/activesupport";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Application, Trails } from "@blazetrails/trailties";
import "../lib/trails-csrf-protection.js";

class TestApp extends Application {}
Application.register(TestApp);
const config = Trails.application!.config;
config.setRoot(import.meta.dirname);
config.sessionStore(":cookie_store", { key: "cookie_store_key" });
config.secretKeyBase = "secret_key_base";
config.eagerLoad = false;
config.hosts.length = 0;
const logger = new Logger(null);
config.logger = logger;
Trails.logger = logger;
OmniAuth.config().logger = logger;

config.middleware.use(Builder, {}, (builder: Builder) => {
  builder.provider("developer");
});

await Trails.initializeBang();

Trails.application!.routes().draw(function () {
  this.get("sign_in", { to: "application#signIn" });
  this.get("token", { to: "application#token" });
  this.get("auth/failure", { to: "application#failure" });
  this.match("auth/developer/callback", { to: "application#callback", via: ["get", "post"] });
});

constSet(
  TopLevel,
  "ApplicationController",
  class ApplicationController extends ActionController.Base {
    async token(): Promise<void> {
      await this.render({ plain: await this.formAuthenticityToken() });
    }

    async signIn(): Promise<void> {
      await this.render({
        inline: `<%= buttonTo("Sign in", "/auth/developer", { method: "post" }) %>\n`,
      });
    }

    async failure(): Promise<void> {
      await this.render({ plain: this.params.get("message") as string });
    }

    async callback(): Promise<void> {
      await this.render({
        plain: `Hello ${this.params.get("name")} (${this.params.get("email")})!`,
      });
    }
  },
);
