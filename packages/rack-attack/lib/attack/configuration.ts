import { Rack, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { hashAset } from "@blazetrails/ruby-compat/hash";
import { IPAddr } from "@blazetrails/ruby-compat/ipaddr";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";

import { Blocklist } from "./blocklist.js";
import type { CheckBlock } from "./check.js";
import type { Request } from "./request.js";
import { Safelist } from "./safelist.js";
import { Throttle, type ThrottleData, type ThrottleOptions } from "./throttle.js";
import { Track } from "./track.js";

export type Responder = (req: Request) => RackResponse | Promise<RackResponse>;
export type EnvResponder = (env: RackEnv) => RackResponse | Promise<RackResponse>;

export class Configuration {
  static readonly DEFAULT_BLOCKLISTED_RESPONDER: Responder = (_req) => [
    403,
    { "content-type": "text/plain" },
    ["Forbidden\n"],
  ];

  static readonly DEFAULT_THROTTLED_RESPONDER: Responder = (req) => {
    const retryAfterHeader = Rack.Attack!.configuration.throttledResponseRetryAfterHeader;
    if (retryAfterHeader != null && retryAfterHeader !== false) {
      const matchData = req.env["rack.attack.match_data"] as ThrottleData;
      const now = matchData.epochTime;
      const retryAfter = matchData.period - (now % matchData.period);

      return [
        429,
        { "content-type": "text/plain", "retry-after": String(retryAfter) },
        ["Retry later\n"],
      ];
    } else {
      return [429, { "content-type": "text/plain" }, ["Retry later\n"]];
    }
  };

  safelists!: Record<string, Safelist>;
  blocklists!: Record<string, Blocklist>;
  throttles!: Record<string, Throttle>;
  tracks!: Record<string, Track>;
  anonymousBlocklists!: Blocklist[];
  anonymousSafelists!: Safelist[];
  blocklistedResponder!: Responder;
  throttledResponder!: Responder;
  throttledResponseRetryAfterHeader!: boolean;

  /** @internal */
  private _blocklistedResponse!: EnvResponder | null;
  /** @internal */
  private _throttledResponse!: EnvResponder | null;

  get blocklistedResponse(): EnvResponder | null {
    return this._blocklistedResponse;
  }

  get throttledResponse(): EnvResponder | null {
    return this._throttledResponse;
  }

  set blocklistedResponse(responder: EnvResponder | null) {
    warn(
      "[DEPRECATION] Rack::Attack.blocklisted_response is deprecated. " +
        "Please use Rack::Attack.blocklisted_responder instead.",
    );
    this._blocklistedResponse = responder;
  }

  set throttledResponse(responder: EnvResponder | null) {
    warn(
      "[DEPRECATION] Rack::Attack.throttled_response is deprecated. " +
        "Please use Rack::Attack.throttled_responder instead",
    );
    this._throttledResponse = responder;
  }

  constructor() {
    this.setDefaults();
  }

  safelist(name: string | CheckBlock | null = null, block?: CheckBlock): Safelist | Safelist[] {
    if (typeof name === "function") {
      block = name;
      name = null;
    }
    const safelist = new Safelist(name, block);

    if (name != null) {
      return hashAset(this.safelists, name, safelist);
    } else {
      this.anonymousSafelists.push(safelist);
      return this.anonymousSafelists;
    }
  }

  blocklist(name: string | CheckBlock | null = null, block?: CheckBlock): Blocklist | Blocklist[] {
    if (typeof name === "function") {
      block = name;
      name = null;
    }
    const blocklist = new Blocklist(name, block);

    if (name != null) {
      return hashAset(this.blocklists, name, blocklist);
    } else {
      this.anonymousBlocklists.push(blocklist);
      return this.anonymousBlocklists;
    }
  }

  blocklistIp(ipAddress: string): Blocklist[] {
    this.anonymousBlocklists.push(
      new Blocklist(
        null,
        (request) =>
          request.ip != null &&
          !(request.ip.length === 0) &&
          new IPAddr(ipAddress).includes(new IPAddr(request.ip)),
      ),
    );
    return this.anonymousBlocklists;
  }

  safelistIp(ipAddress: string): Safelist[] {
    this.anonymousSafelists.push(
      new Safelist(
        null,
        (request) =>
          request.ip != null &&
          !(request.ip.length === 0) &&
          new IPAddr(ipAddress).includes(new IPAddr(request.ip)),
      ),
    );
    return this.anonymousSafelists;
  }

  throttle(name: string, options: ThrottleOptions, block?: CheckBlock): Throttle {
    return hashAset(this.throttles, name, new Throttle(name, options, block));
  }

  track(
    name: string,
    options: Partial<ThrottleOptions> | CheckBlock = {},
    block?: CheckBlock,
  ): Track {
    if (typeof options === "function") {
      block = options;
      options = {};
    }
    return hashAset(this.tracks, name, new Track(name, options, block));
  }

  async isSafelisted(request: Request): Promise<boolean> {
    for (const safelist of this.anonymousSafelists) {
      const match = await safelist.isMatchedBy(request);
      if (match != null && match !== false) return true;
    }
    for (const safelist of Object.values(this.safelists)) {
      const match = await safelist.isMatchedBy(request);
      if (match != null && match !== false) return true;
    }
    return false;
  }

  async isBlocklisted(request: Request): Promise<boolean> {
    for (const blocklist of this.anonymousBlocklists) {
      const match = await blocklist.isMatchedBy(request);
      if (match != null && match !== false) return true;
    }
    for (const blocklist of Object.values(this.blocklists)) {
      const match = await blocklist.isMatchedBy(request);
      if (match != null && match !== false) return true;
    }
    return false;
  }

  async isThrottled(request: Request): Promise<boolean> {
    for (const throttle of Object.values(this.throttles)) {
      if (await throttle.isMatchedBy(request)) return true;
    }
    return false;
  }

  async isTracked(request: Request): Promise<Record<string, Track>> {
    for (const track of Object.values(this.tracks)) {
      await track.isMatchedBy(request);
    }
    return this.tracks;
  }

  clearConfiguration(): void {
    this.setDefaults();
  }

  /** @internal */
  private setDefaults(): void {
    this.safelists = {};
    this.blocklists = {};
    this.throttles = {};
    this.tracks = {};
    this.anonymousBlocklists = [];
    this.anonymousSafelists = [];
    this.throttledResponseRetryAfterHeader = false;

    this.blocklistedResponder = Configuration.DEFAULT_BLOCKLISTED_RESPONDER;
    this.throttledResponder = Configuration.DEFAULT_THROTTLED_RESPONDER;

    this._blocklistedResponse = null;
    this._throttledResponse = null;
  }
}
