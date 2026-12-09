import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./controller.js";
import * as m1 from "./cursor.js";
import * as m2 from "./headers.js";
import * as m3 from "./namespaces.js";
import * as m4 from "./order.js";
import * as m5 from "./page.js";
import * as m6 from "./portions/portion-at-cursor.js";
import * as m7 from "./portions/portion-at-offset.js";
import * as m8 from "./ratios.js";
import * as m9 from "./recordset.js";

defineConstants([
  [() => m0, "Controller", "GearedPagination::Controller"],
  [() => m1, "Cursor", "GearedPagination::Cursor"],
  [() => m2, "Headers", "GearedPagination::Headers"],
  [() => m4, "Order", "GearedPagination::Order"],
  [() => m5, "Page", "GearedPagination::Page"],
  [() => m6, "PortionAtCursor", "GearedPagination::PortionAtCursor"],
  [() => m6, "Equal", "GearedPagination::PortionAtCursor::Equal"],
  [() => m6, "Inequal", "GearedPagination::PortionAtCursor::Inequal"],
  [() => m6, "Match", "GearedPagination::PortionAtCursor::Match"],
  [() => m6, "Predicate", "GearedPagination::PortionAtCursor::Predicate"],
  [() => m6, "Selection", "GearedPagination::PortionAtCursor::Selection"],
  [() => m7, "PortionAtOffset", "GearedPagination::PortionAtOffset"],
  [() => m8, "Ratios", "GearedPagination::Ratios"],
  [() => m9, "Recordset", "GearedPagination::Recordset"],
  [() => m3, "GearedPagination", "Namespaces::GearedPagination"],
]);
