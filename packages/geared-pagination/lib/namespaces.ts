import { TopLevel } from "@blazetrails/ruby-compat/object";
import { constSet } from "@blazetrails/ruby-compat/include";

import type { Deprecation } from "@blazetrails/activesupport";

type Namespace = { name: string; _deprecator?: Deprecation } & Record<string, unknown>;

export const GearedPagination: Namespace = { name: "GearedPagination" };

constSet(TopLevel, "GearedPagination", GearedPagination);
