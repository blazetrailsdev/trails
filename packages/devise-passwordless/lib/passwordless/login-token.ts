import { stripHeredoc } from "@blazetrails/activesupport";
import { Devise } from "../namespaces.js";

export class LoginToken {
  static secretKey(): string | null {
    Devise.Passwordless.deprecator().warn(
      stripHeredoc(`        [Devise-Passwordless] \`Devise::Passwordless::LoginToken.secret_key\` is
        deprecated and will be removed in a future release. Please use
        \`Devise::Passwordless.secret_key\` instead.
`),
    );
    return Devise.Passwordless.secretKey();
  }
}

Devise.Passwordless.LoginToken = LoginToken;
