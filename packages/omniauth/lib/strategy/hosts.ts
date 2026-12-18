import type { Request } from "@blazetrails/rack";
import { TopLevel, rtest } from "@blazetrails/ruby-compat/object";
import { isCasecmp } from "@blazetrails/ruby-compat/string/case-mapping";
import type { Options } from "../strategy.js";

/** @noRailsEquivalent PERMANENT */
export interface HostsHost {
  options: Options;
  request(): Request;
  log(level: string, message: string): unknown;
  failBang(messageKey: string, exception?: unknown): Promise<unknown>;
  isFullHostSet(): boolean;
}

export const Hosts = {
  /** @internal */
  isAllowedHost(this: HostsHost): boolean {
    if (this.isFullHostSet()) return true;

    const allowedHosts = TopLevel.OmniAuth!.config().allowedHosts as (string | RegExp)[] | null;
    if (!rtest(allowedHosts)) return true;

    const host = this.request().host;
    return allowedHosts.some((allowed) =>
      allowed instanceof RegExp
        ? host != null &&
          new RegExp(`^(?:${allowed.source})$`, allowed.flags.replace("m", "")).test(host)
        : isCasecmp(allowed, host) === true,
    );
  },

  /** @internal */
  isFullHostSet(this: HostsHost): boolean {
    const fullHost = this.options.get("fullHost");
    return (rtest(fullHost) ? fullHost : TopLevel.OmniAuth!.config().fullHost) != null;
  },

  /** @internal */
  warnIfUsingRequestHost(this: HostsHost): void {
    if (this.isFullHostSet() || rtest(TopLevel.OmniAuth!.config().allowedHosts)) return;

    this.log(
      "warn",
      `  OmniAuth is building callback URLs from the request's host, which comes
  from the Host or X-Forwarded-Host header and can be forged unless your
  app or a proxy in front of it checks it. To fix this, set either:
  OmniAuth.config.full_host = 'https://example.com'
  OmniAuth.config.allowed_hosts = ['example.com']
`,
    );
  },

  /** @internal */
  invalidHostBang(this: HostsHost): Promise<unknown> {
    return this.failBang(
      "invalid-host",
      new TopLevel.OmniAuth!.Error("The request host is not in OmniAuth.config.allowed_hosts"),
    );
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Hosts, null, "OmniAuth::Strategy::Hosts"]]);
