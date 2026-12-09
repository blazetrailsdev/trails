import { B64 } from "../../../modules/b64.js";
import type { Pagy } from "../../../pagy.js";

/** @internal */
export function dataPagyAttribute(this: Pagy, ...args: unknown[]): string {
  const data = JSON.stringify(args, (_key, value: unknown) => (value === undefined ? null : value));
  return `data-pagy="${B64.encode(data)}"`;
}
