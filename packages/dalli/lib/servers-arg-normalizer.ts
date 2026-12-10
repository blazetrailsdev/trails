import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { URI } from "@blazetrails/ruby-compat/uri";
import { Dalli } from "./dalli.js";

export const ServersArgNormalizer = {
  ENV_VAR_NAME: "MEMCACHE_SERVERS",
  DEFAULT_SERVERS: Object.freeze(["127.0.0.1:11211"]) as readonly string[],
  URI_CREDENTIAL_WARNING:
    "Dalli 5.0 removed SASL authentication. Credentials in memcached:// URIs are ignored.",

  normalizeServers(arg: unknown): string[] {
    arg = ServersArgNormalizer.applyDefaults(arg);
    ServersArgNormalizer.validateType(arg);
    return (Array.isArray(arg) ? (arg as string[]) : [arg as string])
      .flatMap((s) => s.split(","))
      .filter((s) => s !== "")
      .map((s) => ServersArgNormalizer.withoutCredentials(s));
  },

  withoutCredentials(server: string): string {
    if (!(server.startsWith("memcached://") && server.includes("@"))) return server;

    const uri = URI.parse(server);
    if (uri.userinfo == null) return server;

    Dalli.logger().warn(ServersArgNormalizer.URI_CREDENTIAL_WARNING);
    uri.user = null;
    return uri.toString();
  },

  /** @missingRailsCall fetch — PERMANENT */
  applyDefaults(arg: unknown): unknown {
    if (arg != null) return arg;

    return process.env[ServersArgNormalizer.ENV_VAR_NAME] ?? ServersArgNormalizer.DEFAULT_SERVERS;
  },

  validateType(arg: unknown): void {
    if (typeof arg === "string") return;
    if (Array.isArray(arg) && arg.every((s) => typeof s === "string")) return;

    throw new ArgumentError(
      "An explicit servers argument must be a comma separated string or an array containing strings.",
    );
  },
};
