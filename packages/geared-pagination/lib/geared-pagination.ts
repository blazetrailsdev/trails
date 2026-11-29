import { GearedPagination as GearedPaginationSeat } from "./namespaces.js";
import { Deprecation } from "@blazetrails/activesupport";
import { VERSION } from "./version.js";
import "./constants.generated.js";

let deprecator: Deprecation | undefined;

const GearedPaginationMembers = {
  VERSION,

  isRails71(): boolean {
    return true;
  },

  deprecator(): Deprecation {
    return (deprecator ??= new Deprecation(VERSION, "GearedPagination"));
  },
};

export const GearedPagination = Object.defineProperties(
  GearedPaginationSeat,
  Object.getOwnPropertyDescriptors(GearedPaginationMembers),
) as typeof GearedPaginationSeat & typeof GearedPaginationMembers;

export { Controller } from "./controller.js";
export { Cursor } from "./cursor.js";
export { Headers } from "./headers.js";
export { Order } from "./order.js";
export { Page } from "./page.js";
export { PortionAtCursor } from "./portions/portion-at-cursor.js";
export { PortionAtOffset } from "./portions/portion-at-offset.js";
export { Ratios } from "./ratios.js";
export { Recordset } from "./recordset.js";
