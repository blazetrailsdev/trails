import "@blazetrails/actionpack";
import {
  Autoload,
  I18n,
  OrderedOptions,
  TopLevel,
  type Extended,
} from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { Trailtie as BaseTrailtie } from "@blazetrails/trailties/trailtie";
import { en } from "./responders/locales/en.js";
import { Responders } from "./namespaces.js";

type ResponderSeats = {
  Responder: { errorStatus: unknown; redirectStatus: unknown };
  RespondWith: object;
};

interface RespondersConfig extends OrderedOptions {
  flashKeys: string[];
  namespaceLookup: boolean;
  errorStatus: string;
  redirectStatus: string;
}

const ActionController = TopLevel.ActionController as unknown as Autoload.Autoload &
  Extended<typeof Autoload> &
  ResponderSeats;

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

/**
 * @missingRailsCall require — CONVERGEABLE responders-http-cache-collection-controller-method
 * @missingRailsCall initializer — CONVERGEABLE responders-flash-responder
 * @missingRailsCall onLoad — CONVERGEABLE responders-respond-with
 */
export class Trailtie extends BaseTrailtie {
  static {
    BaseTrailtie.register(this);

    this.config.set("responders", new OrderedOptions());
    this.config.responders.flashKeys = ["notice", "alert"];
    this.config.responders.namespaceLookup = false;
    this.config.responders.errorStatus = "ok";
    this.config.responders.redirectStatus = "found";

    const enPath = File.expandPath(
      "responders/locales/en.js",
      File.dirname(decodeURIComponent(new URL(import.meta.url).pathname)),
    );
    I18n.registerLocaleModule(enPath, { en });
    I18n.loadPath().push(enPath);
  }
}

export { Responders };
