import "./constants.generated.js";
import "@blazetrails/devise";
import "./namespaces.js";
import { VERSION } from "./passwordless/version.js";
import "./monkeypatch.js";
import { Deprecation, isPresent } from "@blazetrails/activesupport";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { toSym } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Devise } from "./namespaces.js";
import "./passwordless/trails.js";
import "./models/magic-link-authenticatable.js";
import "./passwordless/tokenizers/message-encryptor-tokenizer.js";
import "./passwordless/tokenizers/signed-global-id-tokenizer.js";

export { VERSION };

export class InvalidOrExpiredTokenError extends StandardError {}

export class InvalidTokenError extends InvalidOrExpiredTokenError {}

export class ExpiredTokenError extends InvalidOrExpiredTokenError {}

let _deprecator: Deprecation | undefined;
export function deprecator(): Deprecation {
  return (_deprecator ??= new Deprecation("1.1", "Devise-Passwordless"));
}

export function secretKey(): string | null {
  if (isPresent(Devise.passwordlessSecretKey)) {
    return Devise.passwordlessSecretKey;
  } else {
    return Devise.secretKey;
  }
}

export const FILTER_PARAMS_WARNING =
  "[DEVISE-PASSWORDLESS] We have detected that your Rails configuration does not " +
  "filter :token parameters out of your logs. You should append :token to your " +
  "config.filter_parameters Rails setting so that magic link tokens don't " +
  "leak out of your logs.";

export function checkFilterParameters(params: unknown[]): void {
  try {
    if (params.find((p) => toSym(p) === ":token") == null) {
      warn(FILTER_PARAMS_WARNING);
    }
  } catch (e) {
    if (!(e instanceof NoMethodError)) throw e;
  }
}

Object.assign(Devise.Passwordless, {
  VERSION,
  InvalidOrExpiredTokenError,
  InvalidTokenError,
  ExpiredTokenError,
  deprecator,
  secretKey,
  FILTER_PARAMS_WARNING,
  checkFilterParameters,
});
