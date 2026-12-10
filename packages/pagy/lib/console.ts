import { include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

import "./index.js";
import { Console } from "./modules/console.js";

include(TopLevel, Console);
