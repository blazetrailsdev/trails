import { Autoload, TopLevel, extend, type Extended } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";

type AutoloadModule = Autoload.Autoload & Extended<typeof Autoload>;

export const Responders = { name: "Responders", loadPath: {} } as AutoloadModule & {
  FlashResponder: { flashKeys: unknown; namespaceLookup: unknown };
  HttpCacheResponder: unknown;
  CollectionResponder: unknown;
};
extend(Responders, Autoload);

constSet(TopLevel, "Responders", Responders);
