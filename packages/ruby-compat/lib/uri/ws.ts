import { classpaths } from "../classpath.js";
import { URI, Util } from "./common.js";
import { Generic } from "./generic.js";

/**
 * `URI::WS` (`vendor/ruby/v3.3.11/lib/uri/ws.rb:22`).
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

  /**
   * `self.build` (`vendor/ruby/v3.3.11/lib/uri/ws.rb:56-59`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static override build(args: unknown[] | Record<string, unknown>): Generic {
    const tmp = Util.makeComponentsHash(this, args);
    return super.build(tmp);
  }

  /** `request_uri` (`vendor/ruby/v3.3.11/lib/uri/ws.rb:74-78`). */
  requestUri(): string | null {
    if (this._path == null) return null;
    const url = this._query != null ? `${this._path}?${this._query}` : this._path;
    return url.startsWith("/") ? url : "/" + url;
  }
}

URI.registerScheme("WS", WS);

classpaths.set(WS, { path: "URI::WS", permanent: true });
