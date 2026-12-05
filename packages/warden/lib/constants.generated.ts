import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./config.js";
import * as m1 from "./errors.js";
import * as m2 from "./hooks.js";
import * as m3 from "./manager.js";
import * as m4 from "./mixins/common.js";
import * as m5 from "./proxy.js";
import * as m6 from "./session-serializer.js";
import * as m7 from "./strategies.js";
import * as m8 from "./strategies/base.js";
import * as m9 from "./test/helpers.js";
import * as m10 from "./test/mock.js";
import * as m11 from "./test/warden-helpers.js";
import * as m12 from "./warden.js";

defineConstants([
  [() => m0, "Config", "Warden::Config"],
  [() => m2, "Hooks", "Warden::Hooks"],
  [() => m3, "Manager", "Warden::Manager"],
  [() => m4, "Mixins", "Warden::Mixins"],
  [() => m4, "Common", "Warden::Mixins::Common"],
  [() => m12, "NotAuthenticated", "Warden::NotAuthenticated"],
  [() => m5, "Proxy", "Warden::Proxy"],
  [() => m1, "Errors", "Warden::Proxy::Errors"],
  [() => m6, "SessionSerializer", "Warden::SessionSerializer"],
  [() => m7, "Strategies", "Warden::Strategies"],
  [() => m8, "Base", "Warden::Strategies::Base"],
  [() => m9, "Helpers", "Warden::Test::Helpers"],
  [() => m10, "Mock", "Warden::Test::Mock"],
  [() => m10, "Session", "Warden::Test::Mock::Session"],
  [() => m11, "WardenHelpers", "Warden::Test::WardenHelpers"],
  [() => m5, "UserNotSet", "Warden::UserNotSet"],
]);
