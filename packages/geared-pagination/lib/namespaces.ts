import { TopLevel, constSet } from "@blazetrails/ruby-compat";

type Namespace = { name: string } & Record<string, unknown>;

export const GearedPagination: Namespace = { name: "GearedPagination" };

constSet(TopLevel, "GearedPagination", GearedPagination);
