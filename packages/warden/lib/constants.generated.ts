import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./config.js";
import * as m1 from "./hooks.js";
import * as m2 from "./mixins/common.js";
import * as m3 from "./session-serializer.js";
import * as m4 from "./strategies.js";
import * as m5 from "./strategies/base.js";

defineConstants([
  [() => m0, "Config", "Warden::Config"],
  [() => m1, "Hooks", "Warden::Hooks"],
  [() => m2, "Mixins", "Warden::Mixins"],
  [() => m2, "Common", "Warden::Mixins::Common"],
  [() => m3, "SessionSerializer", "Warden::SessionSerializer"],
  [() => m4, "Strategies", "Warden::Strategies"],
  [() => m5, "Base", "Warden::Strategies::Base"],
]);
