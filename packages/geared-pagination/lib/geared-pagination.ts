import { GearedPagination as GearedPaginationSeat } from "./namespaces.js";
import { Deprecation } from "@blazetrails/activesupport";
import { registerRailtie } from "@blazetrails/ruby-compat/load";
import { Trails } from "@blazetrails/trailties";
import { VERSION } from "./version.js";

export function isTrails71(): boolean {
  try {
    return Trails.RAILS_VERSION.STRING >= "7.1.0";
  } catch {
    return false;
  }
}

export function deprecator(): Deprecation {
  return (GearedPaginationSeat._deprecator ??= new Deprecation(VERSION, "GearedPagination"));
}

export const GearedPagination = Object.assign(GearedPaginationSeat, {
  VERSION,
  isTrails71,
  deprecator,
});

registerRailtie(() => import("./engine.js"));
