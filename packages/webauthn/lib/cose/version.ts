import { constSet } from "@blazetrails/ruby-compat/include";
import { COSE } from "./namespaces.js";

export const VERSION = "1.4.0";

constSet(COSE, "VERSION", VERSION);
