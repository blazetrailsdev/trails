import { classpaths } from "../classpath.js";
import { URI, Util } from "./common.js";
import { Generic } from "./generic.js";

/**
 * `URI::HTTP` (`vendor/ruby/v3.3.11/lib/uri/http.rb:22`), the class `URI.parse`
 * answers for an `http:` URI, and the superclass of {@link HTTPS}.
 *
 * `authority` and `origin` (`http.rb:96,117`) are not ported, because nothing sends them —
 * and MRI's `authority` here shadows `URI::Generic#authority`
 * (`generic.rb:579`) with a String where the base answers the four-element
 * array `merge` splats, which TypeScript will not let a subclass do.
 *
 * @noRailsEquivalent PERMANENT — Ruby stdlib, not Rails: `URI::HTTP`
 * (`vendor/ruby/v3.3.11/lib/uri/http.rb:22`) ships with the interpreter.
 */
export class HTTP extends Generic {
  /** `DEFAULT_PORT` (`vendor/ruby/v3.3.11/lib/uri/http.rb:24`). */
  static override readonly DEFAULT_PORT: number | null = 80;

  /**
   * `COMPONENT` (`vendor/ruby/v3.3.11/lib/uri/http.rb:27-33`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static override readonly COMPONENT: readonly string[] = Object.freeze([
    "scheme",
    "userinfo",
    "host",
    "port",
    "path",
    "query",
    "fragment",
  ]);

  /**
   * `self.build` (`vendor/ruby/v3.3.11/lib/uri/http.rb:59-62`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static override build(args: unknown[] | Record<string, unknown>): Generic {
    const tmp = Util.makeComponentsHash(this, args);
    return super.build(tmp);
  }

  /** `request_uri` (`vendor/ruby/v3.3.11/lib/uri/http.rb:77-82`), what `Net::HTTP` sends as the path. */
  /** @noRailsEquivalent PERMANENT */
  requestUri(): string | null {
    if (this.path == null) return null;

    const url = this.query != null ? `${this.path}?${this.query}` : this.path;
    return url.startsWith("/") ? url : "/" + url;
  }
}

URI.registerScheme("HTTP", HTTP);

classpaths.set(HTTP, { path: "URI::HTTP", permanent: true });
