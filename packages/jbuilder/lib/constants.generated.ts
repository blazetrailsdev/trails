import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./blank.js";
import * as m1 from "./errors.js";
import * as m2 from "./key-formatter.js";

defineConstants([
  [() => m1, "ArrayError", "Jbuilder::ArrayError"],
  [() => m0, "Blank", "Jbuilder::Blank"],
  [() => m2, "KeyFormatter", "Jbuilder::KeyFormatter"],
  [() => m1, "MergeError", "Jbuilder::MergeError"],
  [() => m1, "NullError", "Jbuilder::NullError"],
]);
