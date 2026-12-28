import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { CommandLine } from "./command-line.js";

/** @noRailsEquivalent PERMANENT */
export const Terrapin = { name: "Terrapin", CommandLine };

constSet(TopLevel, "Terrapin", Terrapin);
