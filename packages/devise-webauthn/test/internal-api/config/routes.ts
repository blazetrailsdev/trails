import { Trails } from "@blazetrails/trailties";

Trails.application!.routes().draw(function () {
  this.deviseFor("accounts", { skip: ["passkeyAuthentication", "twoFactorAuthentication"] });

  this.deviseScope("account", () => {
    this.scope({ path: "accounts", module: "devise", as: "account" }, () => {
      this.resources("passkeys", { only: ["create", "destroy"] });
      this.resources("second_factor_webauthn_credentials", {
        only: ["create", "update", "destroy"],
      });
      this.resource("two_factor_authentication", { only: "create" });
      this.resources(
        "passkey_authentication_options",
        "passkey_registration_options",
        "security_key_authentication_options",
        "security_key_registration_options",
        { only: "create" },
      );
    });
  });
});
