import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { COSE } from "./namespaces.js";

export class Error extends StandardError {}

COSE.Error = Error;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Error, null, "COSE::Error"]]);
