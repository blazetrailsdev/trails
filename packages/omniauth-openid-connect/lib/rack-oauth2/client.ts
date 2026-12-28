import {
  genericTokenEndpointRequest,
  type AuthorizationServer,
  type ClientAuth,
} from "oauth4webapi";
import { JWT, KeyBase } from "@blazetrails/jwt";
import { isPresent } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { Base64 } from "@blazetrails/ruby-compat/base64";
