import { classpaths } from "../classpath.js";
import { URI } from "./common.js";
import { Generic } from "./generic.js";

/**
 * `URI::WS` (`vendor/ruby/v3.3.11/lib/uri/ws.rb:22`). `build` (`ws.rb:56`) is
 * not ported, as `URI::HTTP`'s is not, since `Util.make_components_hash` is
 * not.
 *
 * @noRailsEquivalent PERMANENT — Ruby stdlib, not Rails: `URI::WS`
 * (`vendor/ruby/v3.3.11/lib/uri/ws.rb:22`) ships with the interpreter.
 */
export class WS extends Generic {
  /** `DEFAULT_PORT` (`vendor/ruby/v3.3.11/lib/uri/ws.rb:24`). */
  static override readonly DEFAULT_PORT: number | null = 80;

  /** `COMPONENT` (`vendor/ruby/v3.3.11/lib/uri/ws.rb:27-32`). */
  static override readonly COMPONENT: readonly string[] = Object.freeze([
    "scheme",
    "userinfo",
    "host",
    "port",
    "path",
    "query",
  ]);

  /** `request_uri` (`vendor/ruby/v3.3.11/lib/uri/ws.rb:74-78`). */
  requestUri(): string | null {
    if (this._path == null) return null;
    const url = this._query != null ? `${this._path}?${this._query}` : this._path;
    return url.startsWith("/") ? url : "/" + url;
  }
}

URI.registerScheme("WS", WS);

classpaths.set(WS, { path: "URI::WS", permanent: true });
