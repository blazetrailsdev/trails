import { Mapper } from "@blazetrails/actionpack";
import type { Mapping } from "@blazetrails/devise";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";

type Controllers = Mapping["controllers"];

declare module "@blazetrails/actionpack" {
  interface Mapper {
    /** @internal */
    devisePasswordExpired(mapping: Mapping, controllers: Controllers): void;
    /** @internal */
    deviseVerificationCode(mapping: Mapping, controllers: Controllers): void;
  }
}

/** @internal */
rbModDefineMethod(
  Mapper,
  "devisePasswordExpired",
  function (this: Mapper, mapping: Mapping, controllers: Controllers): void {
    this.resource("password_expired", {
      only: ["show", "update"],
      path: mapping.pathNames.get("passwordExpired"),
      controller: controllers.get("passwordExpired"),
    });
  },
);

/** @internal */
rbModDefineMethod(
  Mapper,
  "deviseVerificationCode",
  function (this: Mapper, mapping: Mapping, controllers: Controllers): void {
    this.resource("paranoid_verification_code", {
      only: ["show", "update"],
      path: mapping.pathNames.get("verificationCode"),
      controller: controllers.get("paranoidVerificationCode"),
    });
  },
);
