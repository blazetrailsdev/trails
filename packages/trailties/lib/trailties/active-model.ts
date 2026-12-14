import "../constants.trailties-active-model.generated.js";
import { onLoad, TopLevel } from "@blazetrails/activesupport";
import * as ActiveModel from "@blazetrails/activemodel";
import { Trailtie as BaseTrailtie } from "../trailtie.js";

export interface ActiveModelConfig {
  i18nCustomizeFullMessage?: boolean;
}

declare module "../trailtie/configuration.js" {
  interface Configuration {
    activeModel: ActiveModelConfig;
  }
}

export class Trailtie extends BaseTrailtie {
  static {
    BaseTrailtie.register(this);

    this.config.eagerLoadNamespaces.push(ActiveModel.ActiveModel);

    this.config.set("activeModel", {} satisfies ActiveModelConfig);

    this.initializer("active_model.deprecator", { before: "load_environment_config" }, (app) => {
      app.deprecators.set("activeModel", ActiveModel.deprecator());
    });

    this.initializer("active_model.secure_password", () => {
      onLoad("active_model_secure_password", () => {
        ActiveModel.SecurePassword.minCost = TopLevel.Trails!.env.isTest();
      });
    });

    this.initializer("active_model.i18n_customize_full_message", (app) => {
      onLoad("active_model_error", () => {
        ActiveModel.Error.i18nCustomizeFullMessage =
          app.config.activeModel.i18nCustomizeFullMessage || false;
      });
    });
  }
}
