import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./diff.js";
import * as m1 from "./missing-keys.js";

defineConstants([
  [() => m0, "Diff", "Dotenv::Diff"],
  [() => m1, "Error", "Dotenv::Error"],
  [() => m1, "MissingKeys", "Dotenv::MissingKeys"],
]);
