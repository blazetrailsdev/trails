import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Diff } from "./diff.js";
import { Error, MissingKeys } from "./missing-keys.js";
import { VERSION } from "./version.js";
import "./constants.generated.js";

export const Dotenv = { name: "Dotenv", VERSION, Error, MissingKeys, Diff };

export { VERSION, Error, MissingKeys, Diff };

constSet(TopLevel, "Dotenv", Dotenv);
