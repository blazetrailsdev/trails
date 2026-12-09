import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./controller.js";
import * as m1 from "./cursor.js";
import * as m2 from "./headers.js";
import * as m3 from "./order.js";
import * as m4 from "./page.js";
import * as m5 from "./portions/portion-at-cursor.js";
import * as m6 from "./portions/portion-at-offset.js";
import * as m7 from "./ratios.js";
import * as m8 from "./recordset.js";

defineConstants([
  [() => m0, "Controller", "GearedPagination::Controller"],
  [() => m1, "Cursor", "GearedPagination::Cursor"],
  [() => m2, "Headers", "GearedPagination::Headers"],
  [() => m3, "Order", "GearedPagination::Order"],
  [() => m4, "Page", "GearedPagination::Page"],
  [() => m5, "PortionAtCursor", "GearedPagination::PortionAtCursor"],
  [() => m5, "Equal", "GearedPagination::PortionAtCursor::Equal"],
  [() => m5, "Inequal", "GearedPagination::PortionAtCursor::Inequal"],
  [() => m5, "Match", "GearedPagination::PortionAtCursor::Match"],
  [() => m5, "Predicate", "GearedPagination::PortionAtCursor::Predicate"],
  [() => m5, "Selection", "GearedPagination::PortionAtCursor::Selection"],
  [() => m6, "PortionAtOffset", "GearedPagination::PortionAtOffset"],
  [() => m7, "Ratios", "GearedPagination::Ratios"],
  [() => m8, "Recordset", "GearedPagination::Recordset"],
]);
