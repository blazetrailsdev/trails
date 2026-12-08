import { Check, type CheckBlock } from "./check.js";
import type { Request } from "./request.js";
import { Throttle, type ThrottleOptions } from "./throttle.js";

export class Track {
  readonly filter: Throttle | Check;

  constructor(name: string, options: Partial<ThrottleOptions> = {}, block?: CheckBlock) {
    options.type = "track";

    this.filter =
      options.limit != null &&
      (options.limit as unknown) !== false &&
      options.period != null &&
      (options.period as unknown) !== false
        ? new Throttle(name, options as ThrottleOptions, block)
        : new Check(name, options, block);
  }

  async isMatchedBy(request: Request): Promise<unknown> {
    return await this.filter.isMatchedBy(request);
  }
}
