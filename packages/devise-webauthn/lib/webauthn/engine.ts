import { onLoad } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { Trails, type Application } from "@blazetrails/trailties";
import { Engine as TrailsEngine } from "@blazetrails/trailties/engine";
import { Devise } from "../namespaces.js";

export class Engine extends TrailsEngine {
  static {
    TrailsEngine.register(this, import.meta.url);
    this.calledFrom(File.dirname(this.calledFrom()!));
    this.isolateNamespace(Devise.Webauthn);

    /** @inventedArm add — PERMANENT */
    this.config.paths().add("config/locales", {
      with: File.join(File.dirname(import.meta.dirname), "config", "locales"),
      glob: `**/*${File.extname(import.meta.filename)}`,
    });

    this.initializer("devise.webauthn.add_module", () => {
      Devise.addModule("passkeyAuthenticatable", {
        model: "devise/models/passkey_authenticatable",
        strategy: true,
        route: { passkeyAuthentication: [] },
      });

      Devise.addModule("webauthnTwoFactorAuthenticatable", {
        model: "devise/models/webauthn_two_factor_authenticatable",
        strategy: false,
        route: { twoFactorAuthentication: [] },
      });
    });

    this.initializer("devise.webauthn.helpers", () => {
      onLoad("action_view", function (this: object) {
        include(this, Devise.Webauthn.CredentialsHelper!);
      });
    });

    this.initializer("devise.webauthn.url_helpers", () => {
      Devise.includeHelpers(Devise.Webauthn);
    });

    this.initializer("devise.webauthn.filter_parameters", (app: Application) => {
      app.config.filterParameters = [
        ...app.config.filterParameters,
        "twoFactorToken",
        "two_factor_token",
      ];
    });

    this.initializer("devise.webauthn.assets", () => {
      const config = Trails.application!.config as {
        isRespondTo(name: string): boolean;
        get(name: string): unknown;
      };
      if (config.isRespondTo("assets")) {
        const assets = config.get("assets") as { precompile: string[] };
        assets.precompile = [...assets.precompile, "devise/webauthn.js"];
      }
    });
  }
}

constSet(Devise.Webauthn, "Engine", Engine);
