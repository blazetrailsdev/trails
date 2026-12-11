import "@blazetrails/actionpack";
import {
  Autoload,
  I18n,
  onLoad,
  OrderedOptions,
  TopLevel,
  type Extended,
} from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { Trailtie as BaseTrailtie } from "@blazetrails/trailties/trailtie";
import { include } from "@blazetrails/ruby-compat/include";
import { RespondWith } from "./action-controller/respond-with.js";
import "./controller-method.js";
import { Responder } from "./action-controller/responder.js";
import { FlashResponder } from "./flash-responder.js";
import { en } from "./responders/locales/en.js";
import { Responders } from "./namespaces.js";

interface RespondersConfig extends OrderedOptions {
  flashKeys: string[];
  namespaceLookup: boolean;
  errorStatus: string;
  redirectStatus: string;
}

const ActionController = TopLevel.ActionController as unknown as Autoload.Autoload &
  Extended<typeof Autoload>;

declare module "@blazetrails/trailties/trailtie/configuration" {
  interface Configuration {
    responders: RespondersConfig;
  }
}

ActionController.autoload("Responder", "action_controller/responder");
ActionController.autoload("RespondWith", "action_controller/respond_with");

Responders.autoload("FlashResponder", "responders/flash_responder");
Responders.autoload("HttpCacheResponder", "responders/http_cache_responder");
Responders.autoload("CollectionResponder", "responders/collection_responder");

export class Trailtie extends BaseTrailtie {
  static {
    BaseTrailtie.register(this);

    this.config.set("responders", new OrderedOptions());
    this.config.responders.flashKeys = ["notice", "alert"];
    this.config.responders.namespaceLookup = false;
    this.config.responders.errorStatus = ":ok";
    this.config.responders.redirectStatus = ":found";

    const enPath = File.expandPath(
      "responders/locales/en.js",
      File.dirname(decodeURIComponent(new URL(import.meta.url).pathname)),
    );
    I18n.registerLocaleModule(enPath, { en });
    I18n.loadPath().push(enPath);

    this.initializer("responders.flash_responder", (app) => {
      const responders = (app as { config: { responders: RespondersConfig } }).config.responders;
      (FlashResponder as unknown as { flashKeys: string[] }).flashKeys = responders.flashKeys;
      (FlashResponder as unknown as { namespaceLookup: boolean }).namespaceLookup =
        responders.namespaceLookup;
      Responder.errorStatus = responders.errorStatus;
      Responder.redirectStatus = responders.redirectStatus;
    });
  }
}

Responders.Trailtie = Trailtie;

onLoad("action_controller", function (this: object) {
  include(this, RespondWith);
});

export { Responders };

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Trailtie, null, "Responders::Trailtie"]]);
