import { ActionController } from "../../namespaces.js";
import { Concern, extend, include } from "@blazetrails/activesupport";
import { rbCallSuper, reopenable } from "@blazetrails/ruby-compat/include";
import { Rendering } from "../metal/rendering.js";

export function renderToBody(
  this: { _processOptions(options: Record<string, unknown>): unknown },
  options: Record<string, unknown> = {},
): unknown {
  this._processOptions(options);
  return rbCallSuper(this, renderToBody, options);
}

export const ApiRendering = { renderToBody };
/** @noRailsEquivalent PERMANENT */
Object.defineProperty(ApiRendering, reopenable, { value: true });
extend(ApiRendering, Concern);
Concern.included.call(ApiRendering, null, function (this: object) {
  include(this, Rendering);
});

ActionController.ApiRendering = ApiRendering;
