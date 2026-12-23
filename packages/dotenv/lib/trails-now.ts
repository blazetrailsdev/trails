import { rbFCaller } from "@blazetrails/ruby-compat/backtrace-location";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import "./load.js";

warn(
  '[DEPRECATION] `require "dotenv/trails-now"` is deprecated. Use `require "dotenv/load"` instead.',
  rbFCaller()[0],
);
