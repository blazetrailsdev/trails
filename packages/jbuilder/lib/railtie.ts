import { Template } from "@blazetrails/actionview";
import { include, onLoad, TopLevel } from "@blazetrails/activesupport";
import { Trailtie } from "@blazetrails/trailties/trailtie";
import { JbuilderHandler } from "./jbuilder-template.js";

type ApiController = { helperMethod(...methods: string[]): void };
type ActionControllerNamespace = { Helpers: object; ImplicitRender: object };

export class Railtie extends Trailtie {
  static {
    Trailtie.register(this);

    /** @missingRailsCall include — CONVERGEABLE jbuilder-api-rendering-includes-action-view-rendering */
    this.initializer("jbuilder", () => {
      onLoad("action_view", () => {
        Template.registerTemplateHandler("jbuilder", JbuilderHandler);
      });

      onLoad("action_controller_api", function (this: ApiController) {
        const ActionController = TopLevel.ActionController as unknown as ActionControllerNamespace;
        include(this, ActionController.Helpers);
        include(this, ActionController.ImplicitRender);
        this.helperMethod("combinedFragmentCacheKey");
        this.helperMethod("viewCacheDependencies");
      });
    });
  }
}
