import { Mapper } from "@blazetrails/actionpack";
import type { Mapping } from "@blazetrails/devise";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";

type Controllers = Mapping["controllers"];

declare module "@blazetrails/actionpack" {
  interface Mapper {
    /** @internal */
    deviseInvitation(mapping: Mapping, controllers: Controllers): void;
  }
}

/** @internal */
rbModDefineMethod(
  Mapper,
  "deviseInvitation",
  function (this: Mapper, mapping: Mapping, controllers: Controllers): void {
    this.resource(
      "invitation",
      {
        only: ["new", "create", "update"],
        path: mapping.pathNames.get("invitation"),
        controller: controllers.get("invitations"),
      },
      function (this: Mapper) {
        this.get(":edit", { path: mapping.pathNames.get("accept"), as: "accept" });
        this.get(":destroy", { path: mapping.pathNames.get("remove"), as: "remove" });
      },
    );
  },
);
