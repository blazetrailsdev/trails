import { Request, type RackEnv } from "@blazetrails/rack";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { IPAddr } from "@blazetrails/ruby-compat/ipaddr";
import { rbInspect, rbModName, rbProcCall } from "@blazetrails/ruby-compat/object";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";

import { Base } from "./base.js";

export class HostAuthorization extends Base {
  static readonly DOT = ".";
  static readonly PORT_REGEXP = /:\d+$/;
  static readonly SUBDOMAINS = /[a-z0-9\-.]+/;

  static {
    this.defaultReaction("deny");
    this.defaultOptions({ allowIf: null, message: "Host not permitted" });
  }

  /** @internal */
  protected _permittedHosts: string[];
  /** @internal */
  protected _domainHosts: RegExp[];
  /** @internal */
  protected _ipHosts: IPAddr[];
  /** @internal */
  protected _allPermittedHosts: unknown[];

  constructor(...args: ConstructorParameters<typeof Base>) {
    super(...args);
    this._permittedHosts = [];
    this._domainHosts = [];
    this._ipHosts = [];
    this._allPermittedHosts = rbFArray(this.options.permittedHosts);

    for (const host of this._allPermittedHosts) {
      if (typeof host === "string") {
        if (host.startsWith(HostAuthorization.DOT)) {
          const domain = host.slice(1);
          this._permittedHosts.push(domain.toLowerCase());
          this._domainHosts.push(
            new RegExp(`^${HostAuthorization.SUBDOMAINS.source}\\.${regexpEscape(domain)}$`, "i"),
          );
        } else {
          this._permittedHosts.push(host.toLowerCase());
        }
      } else if (host instanceof IPAddr) {
        this._ipHosts.push(host);
      }
    }
  }

  override async isAccepts(env: RackEnv): Promise<boolean> {
    if (this.options.allowIf != null) {
      const allowed = await rbProcCall(this.options.allowIf, env);
      if (allowed != null && allowed !== false) return true;
    }
    if (this._allPermittedHosts.length === 0) return true;

    const request = new Request(env);
    const originHost = this.extractHost(request.hostAuthority);
    const forwardedHost = this.extractHost(request.forwardedAuthority);

    this.debug(
      env,
      `${rbModName(this.constructor)} ` +
        `@all_permitted_hosts=${rbInspect(this._allPermittedHosts)} ` +
        `@permitted_hosts=${rbInspect(this._permittedHosts)} ` +
        `@domain_hosts=${rbInspect(this._domainHosts)} ` +
        `@ip_hosts=${rbInspect(this._ipHosts)} ` +
        `origin_host=${rbInspect(originHost)} ` +
        `forwarded_host=${rbInspect(forwardedHost)}`,
    );

    if (this.isHostPermitted(originHost)) {
      if (forwardedHost == null) {
        return true;
      } else {
        return this.isHostPermitted(forwardedHost);
      }
    } else {
      return false;
    }
  }

  /** @internal */
  private extractHost(authority: string | null): string | null {
    return stringSplit(authority ?? "", HostAuthorization.PORT_REGEXP)[0]?.toLowerCase() ?? null;
  }

  /** @internal */
  private isHostPermitted(host: string | null): boolean {
    return this.isExactMatch(host) || this.isDomainMatch(host) || this.isIpMatch(host);
  }

  /** @internal */
  private isExactMatch(host: string | null): boolean {
    return this._permittedHosts.includes(host as string);
  }

  /** @internal */
  private isDomainMatch(host: string | null): boolean {
    if (host == null) return false;
    if (host.startsWith(HostAuthorization.DOT)) return false;

    return this._domainHosts.some((domainHost) => domainHost.test(host));
  }

  /** @internal */
  private isIpMatch(host: string | null): boolean {
    try {
      return this._ipHosts.some((ipHost) => ipHost.includes(host));
    } catch (e) {
      if (e instanceof IPAddr.InvalidAddressError) return false;
      throw e;
    }
  }
}
