import { Autoload, TopLevel, extend, type Extended } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";

export const Responders = { name: "Responders", loadPath: {} } as Autoload.Autoload &
  Extended<typeof Autoload> & {
    Trailtie?: typeof import("./responders.js").Trailtie;
    FlashResponder?: typeof import("./flash-responder.js").FlashResponder;
    CollectionResponder?: typeof import("./collection-responder.js").CollectionResponder;
    HttpCacheResponder?: typeof import("./http-cache-responder.js").HttpCacheResponder;
    ControllerMethod?: typeof import("./controller-method.js").ControllerMethod;
  };
extend(Responders, Autoload);

constSet(TopLevel, "Responders", Responders);
