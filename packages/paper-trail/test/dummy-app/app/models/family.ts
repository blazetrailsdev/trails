import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export const Family = { name: "Family" };
constSet(TopLevel, "Family", Family);
