import { Mash } from "@blazetrails/hashie/mash.js";
import { include } from "@blazetrails/ruby-compat/include";
import { Snake } from "./snake.js";

export class SymbolKeyed extends Mash {}

include(SymbolKeyed, new Snake({ keyType: "symbol", serializer: false }));

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => SymbolKeyed, null, "SnakyHash::SymbolKeyed"]]);
