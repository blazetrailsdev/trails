import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./diff.js";
import * as m1 from "./environment.js";
import * as m2 from "./missing-keys.js";
import * as m3 from "./parser.js";
import * as m4 from "./substitutions/command.js";
import * as m5 from "./substitutions/variable.js";

defineConstants([
  [() => m0, "Diff", "Dotenv::Diff"],
  [() => m1, "Environment", "Dotenv::Environment"],
  [() => m2, "Error", "Dotenv::Error"],
  [() => m3, "FormatError", "Dotenv::FormatError"],
  [() => m2, "MissingKeys", "Dotenv::MissingKeys"],
  [() => m3, "Parser", "Dotenv::Parser"],
  [() => m4, "Command", "Dotenv::Substitutions::Command"],
  [() => m5, "Variable", "Dotenv::Substitutions::Variable"],
]);
