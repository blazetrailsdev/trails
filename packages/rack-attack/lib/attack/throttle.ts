import { Rack } from "@blazetrails/rack";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbObjRespondTo, rbProcCall, rbObjAsString } from "@blazetrails/ruby-compat/object";

import type { Cache } from "./cache.js";
import type { CheckBlock } from "./check.js";
import type { Request } from "./request.js";

type Callable<T> = (request: Request) => T;

export interface ThrottleOptions {
  limit: number | Callable<number>;
  period: number | Callable<number> | { toI(): number };
  type?: string | null;
}

export interface ThrottleData {
  discriminator: unknown;
  count: number;
  period: number;
  limit: number;
  epochTime: number;
}

export class Throttle {
  static readonly MANDATORY_OPTIONS: readonly ("limit" | "period")[] = Object.freeze([
    "limit",
    "period",
  ] as const);

  readonly name: string;
  readonly limit: number | Callable<number>;
  readonly period: number | Callable<number>;
  readonly block: CheckBlock;
  readonly type: string | null;

  constructor(name: string, options: ThrottleOptions, block?: CheckBlock) {
    this.name = name;
    this.block = block!;
    for (const opt of Throttle.MANDATORY_OPTIONS) {
      if (options[opt] == null || (options[opt] as unknown) === false) {
        throw new ArgumentError(`Must pass :${opt} option`);
      }
    }
    this.limit = options.limit;
    this.period = rbObjRespondTo(options.period, "call")
      ? (options.period as Callable<number>)
      : (toI(options.period) as number);
    this.type = Object.hasOwn(options, "type") ? options.type! : "throttle";
  }

  async cache(): Promise<Cache> {
    return await Rack.Attack!.cache();
  }

  async isMatchedBy(request: Request): Promise<boolean> {
    const discriminator = await this.discriminatorFor(request);
    if (discriminator == null || discriminator === false) return false;

    const currentPeriod = await this.periodFor(request);
    const currentLimit = await this.limitFor(request);
    const cache = await this.cache();
    const count = await cache.count(`${this.name}:${rbObjAsString(discriminator)}`, currentPeriod);

    const data: ThrottleData = {
      discriminator,
      count,
      period: currentPeriod,
      limit: currentLimit,
      epochTime: cache.lastEpochTime!,
    };

    this.annotateRequestWithThrottleData(request, data);

    const throttled = count > currentLimit;
    if (throttled) {
      this.annotateRequestWithMatchedData(request, data);
      Rack.Attack!.instrument(request);
    }
    return throttled;
  }

  /** @internal */
  private async discriminatorFor(request: Request): Promise<unknown> {
    let discriminator = await rbProcCall(this.block, request);
    if (
      discriminator != null &&
      discriminator !== false &&
      Rack.Attack!.throttleDiscriminatorNormalizer != null
    ) {
      discriminator = await rbProcCall(Rack.Attack!.throttleDiscriminatorNormalizer, discriminator);
    }
    return discriminator;
  }

  /** @internal */
  private async periodFor(request: Request): Promise<number> {
    return rbObjRespondTo(this.period, "call")
      ? ((await rbProcCall(this.period, request)) as number)
      : (this.period as number);
  }

  /** @internal */
  private async limitFor(request: Request): Promise<number> {
    return rbObjRespondTo(this.limit, "call")
      ? ((await rbProcCall(this.limit, request)) as number)
      : (this.limit as number);
  }

  /** @internal */
  private annotateRequestWithThrottleData(request: Request, data: ThrottleData): void {
    ((request.env["rack.attack.throttle_data"] ??= {}) as Record<string, ThrottleData>)[this.name] =
      data;
  }

  /** @internal */
  private annotateRequestWithMatchedData(request: Request, data: ThrottleData): void {
    request.env["rack.attack.matched"] = this.name;
    request.env["rack.attack.match_discriminator"] = data.discriminator;
    request.env["rack.attack.match_type"] = this.type;
    request.env["rack.attack.match_data"] = data;
  }
}
