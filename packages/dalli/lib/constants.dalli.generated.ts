import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./rack/session/dalli.js";

defineConstants([
  [() => m0, "Dalli", "Rack::Session::Dalli"],
  [() => m0, "Dalli.MissingSessionError", "Rack::Session::Dalli::MissingSessionError"],
]);
