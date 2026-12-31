import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { SignatureAlgorithm } from "../namespaces.js";

export class Error extends StandardError {}

SignatureAlgorithm.Error = Error;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Error, null, "OpenSSL::SignatureAlgorithm::Error"]]);
