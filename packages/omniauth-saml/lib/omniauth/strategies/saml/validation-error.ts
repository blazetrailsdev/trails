import { Exception } from "@blazetrails/ruby-compat/exception";

export class ValidationError extends Exception {}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ValidationError, null, "OmniAuth::Strategies::SAML::ValidationError"]]);
