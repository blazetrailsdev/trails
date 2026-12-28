import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";

export class Error extends RuntimeError {}

export class MissingCodeError extends Error {}

export class MissingIdTokenError extends Error {}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Error, null, "OmniAuth::OpenIDConnect::Error"],
  [() => MissingCodeError, null, "OmniAuth::OpenIDConnect::MissingCodeError"],
  [() => MissingIdTokenError, null, "OmniAuth::OpenIDConnect::MissingIdTokenError"],
]);
