import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { WebAuthn } from "./namespaces.js";

export class Error extends StandardError {}

WebAuthn.Error = Error;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Error, null, "WebAuthn::Error"]]);
