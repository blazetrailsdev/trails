import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { isBlank, type Logger } from "@blazetrails/activesupport";
import { ActionView } from "@blazetrails/actionview/namespaces";
import { Request } from "../http/request.js";
import { IPAddr } from "@blazetrails/ruby-compat/ipaddr";
import { rtest, rbProcCall } from "@blazetrails/ruby-compat/object";
import { rbEqq } from "@blazetrails/ruby-compat/rb-equal";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { rbFRequire } from "@blazetrails/ruby-compat/load";
import type { DebugView } from "./debug-view.js";
import { ActionDispatch } from "../../namespaces.js";

/** @internal */
export const PORT_REGEX = "(?::\\d+)";
/** @internal */
export const SUBDOMAIN_REGEX = "(?:[a-z0-9-]+\\.)";
/** @internal */
export const IPV4_HOSTNAME = `(?<host>\\d+\\.\\d+\\.\\d+\\.\\d+)${PORT_REGEX}?`;
/** @internal */
export const IPV6_HOSTNAME = "(?<host>[a-f0-9]*:[a-f0-9.:]+)";
/** @internal */
export const IPV6_HOSTNAME_WITH_PORT = `\\[${IPV6_HOSTNAME}\\]${PORT_REGEX}`;
/** @internal */
export const VALID_IP_HOSTNAME: RegExp[] = [
  new RegExp(`^${IPV4_HOSTNAME}$`, "i"),
  new RegExp(`^${IPV6_HOSTNAME}$`, "i"),
  new RegExp(`^${IPV6_HOSTNAME_WITH_PORT}$`, "i"),
];

export type HostPermission =
  | string
  | RegExp
  | IPAddr
  | ((host: string) => unknown)
  | { caseEquals(host: string): unknown };

/** @internal */
export class Permissions {
  private readonly hosts: Exclude<HostPermission, string>[];

  constructor(hosts: HostPermission[] | HostPermission | undefined | null) {
    this.hosts = sanitizeHosts(hosts);
  }

  empty(): boolean {
    return this.hosts.length === 0;
  }

  allows(host: string | null): boolean {
    return this.hosts.some((allowed) => {
      if (allowed instanceof IPAddr) {
        try {
          return rbEqq(allowed, extractHostname(host as string));
        } catch {
          return false;
        }
      } else {
        return rbEqq(allowed, host);
      }
    });
  }
}

/** @internal */
function sanitizeHosts(
  hosts: HostPermission[] | HostPermission | undefined | null,
): Exclude<HostPermission, string>[] {
  const arr = hosts == null ? [] : Array.isArray(hosts) ? hosts : [hosts];
  return arr.map((host) => {
    if (host instanceof RegExp) return sanitizeRegexp(host);
    if (typeof host === "string") return sanitizeString(host);
    return host;
  });
}

/** @internal */
function sanitizeRegexp(host: RegExp): RegExp {
  return new RegExp(`^(?:${host.source})${PORT_REGEX}?$`, host.flags.replace(/[gym]/g, ""));
}

/** @internal */
function sanitizeString(host: string): RegExp {
  const port = /:\d+$/.test(host) ? "" : `${PORT_REGEX}?`;
  if (host.startsWith(".")) {
    return new RegExp(`^${SUBDOMAIN_REGEX}?${regexpEscape(host.slice(1))}${port}$`, "i");
  }
  return new RegExp(`^${regexpEscape(host)}${port}$`, "i");
}

/** @internal */
export function extractHostname(host: string): string {
  for (const re of VALID_IP_HOSTNAME) {
    const m = host.match(re);
    if (m?.groups?.["host"]) return m.groups["host"];
  }
  return host;
}

export interface HostAuthorizationOptions {
  exclude?: (request: Request) => boolean;
  responseApp?: (env: RackEnv) => Promise<RackResponse>;
}

type RackApp =
  | ((env: RackEnv) => Promise<RackResponse>)
  | { call(env: RackEnv): Promise<RackResponse> };

export class HostAuthorization {
  static ALLOWED_HOSTS_IN_DEVELOPMENT: (string | RegExp | IPAddr)[] = [
    ".localhost",
    ".test",
    new IPAddr("0.0.0.0/0"),
    new IPAddr("::/0"),
  ];
  private app: RackApp | { call: RackApp };
  private permissions: Permissions;
  private exclude?: (request: Request) => boolean;
  private responseApp: RackApp;

  constructor(
    app: RackApp | { call: RackApp },
    hosts: HostPermission[] | HostPermission | null | undefined,
    { exclude, responseApp }: HostAuthorizationOptions = {},
  ) {
    this.app = app;
    this.permissions = new Permissions(hosts);
    this.exclude = exclude;

    this.responseApp = responseApp ?? new DefaultResponseApp();
  }

  async call(env: RackEnv): Promise<RackResponse> {
    if (this.permissions.empty()) return rbProcCall(this.app, env) as Promise<RackResponse>;

    const request = new Request(env);
    const blocked = this.blockedHosts(request);

    if (blocked.length === 0 || this.isExcluded(request)) {
      this.markAsAuthorized(request);
      return rbProcCall(this.app, env) as Promise<RackResponse>;
    }

    env["action_dispatch.blocked_hosts"] = blocked;
    return rbProcCall(this.responseApp, env) as Promise<RackResponse>;
  }

  /** @internal */
  private blockedHosts(request: Request): (string | null)[] {
    const out: (string | null)[] = [];
    const originHost = request.getHeader("HTTP_HOST") as string | null;
    if (!this.permissions.allows(originHost)) out.push(originHost);

    const forwardedHost = request.xForwardedHost?.split(/,\s?/).at(-1);
    if (!(isBlank(forwardedHost) || this.permissions.allows(forwardedHost!)))
      out.push(forwardedHost!);
    return out;
  }

  /** @internal */
  private isExcluded(request: Request): boolean {
    return Boolean(this.exclude && this.exclude.call(null, request));
  }

  /** @internal */
  private markAsAuthorized(request: Request): void {
    request.setHeader("action_dispatch.authorized_host", request.host);
  }
}

export class DefaultResponseApp {
  static readonly RESPONSE_STATUS = 403;

  async call(env: RackEnv): Promise<RackResponse> {
    const request = new Request(env);
    const format = request.isXhr() ? "text/plain" : "text/html";
    this.logError(request);
    return this.response(format, String(await this.responseBody(request)));
  }

  /** @internal */
  private async responseBody(request: Request): Promise<Awaited<ReturnType<DebugView["render"]>>> {
    if (!rtest(request.getHeader("action_dispatch.show_detailed_exceptions"))) return "";

    /** @inventedArm rbFRequire — PERMANENT */
    await rbFRequire(ActionDispatch.loadPath, "action_dispatch/middleware/debug_view");

    const template = new ActionDispatch.DebugView({
      hosts: request.env["action_dispatch.blocked_hosts"],
    });
    return template.render({ template: "rescues/blocked_host", layout: "rescues/layout" });
  }

  /** @internal */
  private response(format: string, body: string): RackResponse {
    const bytes = Buffer.byteLength(body, "utf8");
    return [
      DefaultResponseApp.RESPONSE_STATUS,
      {
        "content-type": `${format}; charset=utf-8`,
        "content-length": String(bytes),
      },
      [body],
    ];
  }

  /** @internal */
  private logError(request: Request): void {
    const logger = this.availableLogger(request);
    if (!logger) return;
    const blocked = (request.env["action_dispatch.blocked_hosts"] as (string | null)[]) ?? [];
    logger.error(
      `[ActionDispatch::HostAuthorization::DefaultResponseApp] Blocked hosts: ${blocked.join(", ")}`,
    );
  }

  /** @internal */
  private availableLogger(request: Request): Logger | null {
    return (
      (request.logger as Logger | null | undefined) ?? (ActionView.Base.logger as Logger | null)
    );
  }
}
