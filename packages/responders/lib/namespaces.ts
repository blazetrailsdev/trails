import { Autoload, TopLevel, extend, type Extended } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";

export const Responders = { name: "Responders", loadPath: {} } as Autoload.Autoload &
  Extended<typeof Autoload> & {
    Trailtie?: typeof import("./responders.js").Trailtie;
    Routes?: unknown;
  };
extend(Responders, Autoload);

constSet(TopLevel, "Responders", Responders);
