import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./diff.js";
import * as m1 from "./environment.js";
import * as m2 from "./log-subscriber.js";
import * as m3 from "./missing-keys.js";
import * as m4 from "./parser.js";
import * as m5 from "./replay-logger.js";
import * as m6 from "./substitutions/command.js";
import * as m7 from "./substitutions/variable.js";
import * as m8 from "./trails.js";

defineConstants([
  [() => m0, "Diff", "Dotenv::Diff"],
  [() => m1, "Environment", "Dotenv::Environment"],
  [() => m3, "Error", "Dotenv::Error"],
  [() => m4, "FormatError", "Dotenv::FormatError"],
  [() => m2, "LogSubscriber", "Dotenv::LogSubscriber"],
  [() => m3, "MissingKeys", "Dotenv::MissingKeys"],
  [() => m4, "Parser", "Dotenv::Parser"],
  [() => m5, "ReplayLogger", "Dotenv::ReplayLogger"],
  [() => m6, "Command", "Dotenv::Substitutions::Command"],
  [() => m7, "Variable", "Dotenv::Substitutions::Variable"],
  [() => m8, "Trails", "Dotenv::Trails"],
]);
