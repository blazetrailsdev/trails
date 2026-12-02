import { GearedPagination as GearedPaginationSeat } from "./namespaces.js";
import { Deprecation } from "@blazetrails/activesupport";
import { VERSION } from "./version.js";
import "./constants.generated.js";

export function isTrails71(): boolean {
  return true;
}

export function deprecator(): Deprecation {
  return (GearedPaginationSeat._deprecator ??= new Deprecation(VERSION, "GearedPagination"));
}

export const GearedPagination = Object.assign(GearedPaginationSeat, {
  VERSION,
  isTrails71,
  deprecator,
});

export { Controller } from "./controller.js";
export { Cursor } from "./cursor.js";
export { Headers } from "./headers.js";
export { Order } from "./order.js";
export { Page } from "./page.js";
export { PortionAtCursor } from "./portions/portion-at-cursor.js";
export { PortionAtOffset } from "./portions/portion-at-offset.js";
export { Ratios } from "./ratios.js";
export { Recordset } from "./recordset.js";
