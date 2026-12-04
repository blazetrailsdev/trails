import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./config.js";
import * as m1 from "./hooks.js";
import * as m2 from "./session-serializer.js";

defineConstants([
  [() => m0, "Config", "Warden::Config"],
  [() => m1, "Hooks", "Warden::Hooks"],
  [() => m2, "SessionSerializer", "Warden::SessionSerializer"],
]);
