import { TopLevel } from "@blazetrails/ruby-compat/object";
import { constSet } from "@blazetrails/ruby-compat/include";

type Namespace = { name: string } & Record<string, unknown>;

export const GearedPagination: Namespace = { name: "GearedPagination" };

constSet(TopLevel, "GearedPagination", GearedPagination);
