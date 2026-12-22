import { Mapper } from "@blazetrails/actionpack";
import type { Mapping } from "@blazetrails/devise";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";

type Controllers = Mapping["controllers"];

declare module "@blazetrails/actionpack" {
  interface Mapper {
    /** @internal */
    deviseMagicLink(mapping: Mapping, controllers: Controllers): void;
  }
}

/** @internal */
rbModDefineMethod(
  Mapper,
  "deviseMagicLink",
  function (this: Mapper, mapping: Mapping, controllers: Controllers): void {
    this.resource("magic_link", {
      only: ["show"],
      path: mapping.pathNames.get("magicLink"),
      controller: controllers.get("magicLinks"),
    });
  },
);
