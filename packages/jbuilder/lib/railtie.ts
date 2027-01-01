import { ApiRendering } from "@blazetrails/actionpack/action-controller/api/api-rendering";
import { Rendering, Template } from "@blazetrails/actionview";
import { include, onLoad, TopLevel } from "@blazetrails/activesupport";
import { Trailtie } from "@blazetrails/trailties/trailtie";
import { JbuilderHandler } from "./jbuilder-template.js";

type ApiController = { helperMethod(...methods: string[]): void };
type ActionControllerNamespace = {
  Helpers: object;
  ImplicitRender: object;
};

export class Railtie extends Trailtie {
  static {
    Trailtie.register(this);

    this.initializer("jbuilder", () => {
      onLoad("action_view", () => {
        Template.registerTemplateHandler("jbuilder", JbuilderHandler);
      });

      include(ApiRendering, Rendering);

      onLoad("action_controller_api", function (this: ApiController) {
        const ActionController = TopLevel.ActionController as unknown as ActionControllerNamespace;
        include(this, ActionController.Helpers);
        include(this, ActionController.ImplicitRender);
        this.helperMethod("combinedFragmentCacheKey");
        this.helperMethod("viewCacheDependencies");
      });
    });

    this.generators(async (app) => {
      const { Generators } = TopLevel.Trails as unknown as {
        Generators: {
          configureBang(config: unknown): void;
          hiddenNamespaces(): string[];
        };
      };
      Generators.configureBang((app as { config: { generators(): unknown } }).config.generators());
      const hidden = Generators.hiddenNamespaces();
      hidden.splice(0, hidden.length, ...new Set(hidden));
      await import("./generators/trails/scaffold-controller-generator.js");
    });
  }
}
export type { JbuilderTemplate } from "./jbuilder-template.js";
