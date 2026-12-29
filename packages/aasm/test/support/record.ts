import { Base } from "@blazetrails/activerecord";
import type { AASMClass } from "../../lib/aasm.js";

/* eslint-disable @typescript-eslint/no-explicit-any */
type RecordClass = { [K in Exclude<keyof typeof Base, "prototype">]: any } & {
  new (attributes?: object): any;
  aasm: AASMClass["aasm"];
};
/* eslint-enable @typescript-eslint/no-explicit-any */

export const Record = Base as unknown as RecordClass;
