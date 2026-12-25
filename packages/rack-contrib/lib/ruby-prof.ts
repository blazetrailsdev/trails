import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import {
  AbstractPrinter,
  CallStackPrinter,
  CallTreePrinter,
  FlatPrinter,
  GraphHtmlPrinter,
  GraphPrinter,
} from "./ruby-prof/printers.js";
import { ALLOCATIONS, PROCESS_TIME, Profile, WALL_TIME } from "./ruby-prof/profile.js";

/** @noRailsEquivalent PERMANENT */
export const RubyProf = {
  name: "RubyProf",
  WALL_TIME,
  PROCESS_TIME,
  ALLOCATIONS,
  Profile,
  AbstractPrinter,
  CallStackPrinter,
  CallTreePrinter,
  FlatPrinter,
  GraphHtmlPrinter,
  GraphPrinter,
};

constSet(TopLevel, "RubyProf", RubyProf);
constSet(RubyProf, "Profile", Profile);
constSet(RubyProf, "AbstractPrinter", AbstractPrinter);
constSet(RubyProf, "CallStackPrinter", CallStackPrinter);
constSet(RubyProf, "CallTreePrinter", CallTreePrinter);
constSet(RubyProf, "FlatPrinter", FlatPrinter);
constSet(RubyProf, "GraphHtmlPrinter", GraphHtmlPrinter);
constSet(RubyProf, "GraphPrinter", GraphPrinter);
