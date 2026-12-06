import { classpaths } from "../classpath.js";
import { URI } from "./common.js";
import { WS } from "./ws.js";

/**
 * `URI::WSS` (`vendor/ruby/v3.3.11/lib/uri/wss.rb:17`).
 *
 * @noRailsEquivalent PERMANENT — Ruby stdlib, not Rails: `URI::WSS`
 * (`vendor/ruby/v3.3.11/lib/uri/wss.rb:17`) ships with the interpreter.
 */
export class WSS extends WS {
  /** `DEFAULT_PORT` (`vendor/ruby/v3.3.11/lib/uri/wss.rb:19`). */
  static override readonly DEFAULT_PORT: number | null = 443;
}

URI.registerScheme("WSS", WSS);

classpaths.set(WSS, { path: "URI::WSS", permanent: true });
