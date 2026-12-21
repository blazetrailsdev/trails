import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Diff } from "./diff.js";
import { Environment } from "./environment.js";
import { Error, MissingKeys } from "./missing-keys.js";
import { FormatError, Parser } from "./parser.js";
import { VERSION } from "./version.js";
import "./constants.generated.js";

export const Dotenv = {
  name: "Dotenv",
  VERSION,
  Error,
  MissingKeys,
  Diff,
  FormatError,
  Parser,
  Environment,
};

export { VERSION, Error, MissingKeys, Diff, FormatError, Parser, Environment };

constSet(TopLevel, "Dotenv", Dotenv);
