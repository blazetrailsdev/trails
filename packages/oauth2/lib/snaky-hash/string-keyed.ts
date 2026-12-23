import { Mash } from "@blazetrails/hashie/mash.js";
import { include } from "@blazetrails/ruby-compat/include";
import { Snake } from "./snake.js";

export class StringKeyed extends Mash {}

include(StringKeyed, new Snake({ keyType: "string", serializer: false }));

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => StringKeyed, null, "SnakyHash::StringKeyed"]]);
