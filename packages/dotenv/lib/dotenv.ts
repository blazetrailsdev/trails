import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Diff } from "./diff.js";
import { Environment } from "./environment.js";
import { Error, MissingKeys } from "./missing-keys.js";
import { FormatError, Parser } from "./parser.js";
import { Command } from "./substitutions/command.js";
import { Variable } from "./substitutions/variable.js";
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
  Substitutions: { name: "Dotenv::Substitutions", Command, Variable },
};

export { VERSION, Error, MissingKeys, Diff };

constSet(TopLevel, "Dotenv", Dotenv);
