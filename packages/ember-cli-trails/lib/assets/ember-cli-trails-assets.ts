import { constSet } from "@blazetrails/ruby-compat/include";
import { EmberCli } from "../ember-cli.js";
import { BuildError, NotSupportedError } from "./errors.js";
import { Url } from "./url.js";
import { VERSION } from "./version.js";

/** @noRailsEquivalent PERMANENT */
export const Assets = {
  name: "EmberCli::Assets",
  BuildError,
  NotSupportedError,
  Url,
  /** @noRailsEquivalent PERMANENT */
  VERSION,
};

constSet(EmberCli, "Assets", Assets);
