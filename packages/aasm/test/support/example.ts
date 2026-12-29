import type { AASMClass } from "../../lib/aasm.js";

/* eslint-disable @typescript-eslint/no-explicit-any */
export class Example {
  [key: string]: any;
  static [key: string]: any;
  declare static aasm: AASMClass["aasm"];
}
/* eslint-enable @typescript-eslint/no-explicit-any */
