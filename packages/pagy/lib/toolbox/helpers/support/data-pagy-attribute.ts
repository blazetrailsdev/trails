import { JSON as RubyJSON } from "@blazetrails/ruby-compat/json";
import { B64 } from "../../../modules/b64.js";
import type { Pagy } from "../../../pagy.js";

/** @internal */
export function dataPagyAttribute(this: Pagy, ...args: unknown[]): string {
  const data = RubyJSON.dump(args);
  return `data-pagy="${B64.encode(data)}"`;
}
