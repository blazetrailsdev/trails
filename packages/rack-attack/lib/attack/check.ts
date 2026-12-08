import { Rack } from "@blazetrails/rack";
import { rbProcCall } from "@blazetrails/ruby-compat/object";

import type { Request } from "./request.js";

export type CheckBlock = (request: Request) => unknown;

export class Check {
  readonly name: string | null;
  readonly block: CheckBlock;
  type: string | null;

  constructor(name: string | null, options: { type?: string | null } = {}, block?: CheckBlock) {
    this.name = name;
    this.block = block!;
    this.type = Object.hasOwn(options, "type") ? options.type! : null;
  }

  async isMatchedBy(request: Request): Promise<unknown> {
    const match = await rbProcCall(this.block, request);
    if (match != null && match !== false) {
      request.env["rack.attack.matched"] = this.name;
      request.env["rack.attack.match_type"] = this.type;
      Rack.Attack!.instrument(request);
    }
    return match;
  }
}
