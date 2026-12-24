import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export const Kitchen = { name: "Kitchen" };
constSet(TopLevel, "Kitchen", Kitchen);
