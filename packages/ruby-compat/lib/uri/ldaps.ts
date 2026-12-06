import { classpaths } from "../classpath.js";
import { URI } from "./common.js";
import { LDAP } from "./ldap.js";

/**
 * `URI::LDAPS` (`vendor/ruby/v3.3.11/lib/uri/ldaps.rb:16`).
 *
 * @noRailsEquivalent PERMANENT — Ruby stdlib, not Rails: `URI::LDAPS`
 * (`vendor/ruby/v3.3.11/lib/uri/ldaps.rb:16`) ships with the interpreter.
 */
export class LDAPS extends LDAP {
  /** `DEFAULT_PORT` (`vendor/ruby/v3.3.11/lib/uri/ldaps.rb:18`). */
  static override readonly DEFAULT_PORT: number | null = 636;
}

URI.registerScheme("LDAPS", LDAPS);

classpaths.set(LDAPS, { path: "URI::LDAPS", permanent: true });
