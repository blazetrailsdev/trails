import { GearedPagination as GearedPaginationSeat } from "./namespaces.js";
import { Deprecation } from "@blazetrails/activesupport";
import { VERSION } from "./version.js";
import "./constants.generated.js";

/** @missingRailsCall version — CONVERGEABLE geared-pagination-rails-7-1-reads-a-rails-compat-version */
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
