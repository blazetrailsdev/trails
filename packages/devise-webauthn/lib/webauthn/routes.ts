import { Mapper } from "@blazetrails/actionpack";
import type { Mapping } from "@blazetrails/devise";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";

type Controllers = Mapping["controllers"];

declare module "@blazetrails/actionpack" {
  interface Mapper {
    /** @internal */
    devisePasskeyAuthentication(mapping: Mapping, controllers: Controllers): void;
    /** @internal */
    deviseTwoFactorAuthentication(mapping: Mapping, controllers: Controllers): void;
  }
}

/** @internal */
rbModDefineMethod(
  Mapper,
  "devisePasskeyAuthentication",
  function (this: Mapper, _mapping: Mapping, controllers: Controllers): void {
    this.resources("passkeys", {
      only: ["new", "create", "destroy"],
      controller: controllers.get("passkeys"),
    });

    this.resources("passkey_authentication_options", {
      only: "create",
      controller: controllers.get("passkeyAuthenticationOptions"),
    });
    this.resources("passkey_registration_options", {
      only: "create",
      controller: controllers.get("passkeyRegistrationOptions"),
    });
  },
);

/** @internal */
rbModDefineMethod(
  Mapper,
  "deviseTwoFactorAuthentication",
  function (this: Mapper, _mapping: Mapping, controllers: Controllers): void {
    this.resource("two_factor_authentication", {
      only: ["new", "create"],
      controller: controllers.get("twoFactorAuthentications"),
    });

    this.resources("second_factor_webauthn_credentials", {
      only: ["new", "create", "update", "destroy"],
      controller: controllers.get("secondFactorWebauthnCredentials"),
    });

    this.resources("security_key_authentication_options", {
      only: "create",
      controller: controllers.get("securityKeyAuthenticationOptions"),
    });
    this.resources("security_key_registration_options", {
      only: "create",
      controller: controllers.get("securityKeyRegistrationOptions"),
    });
  },
);
