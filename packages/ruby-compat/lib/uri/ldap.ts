import { classpaths } from "../classpath.js";
import { InvalidURIError, URI } from "./common.js";
import { Generic } from "./generic.js";

/**
 * `URI::LDAP` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:23`). `build`
 * (`ldap.rb:74`) is not ported, as `URI::HTTP`'s is not, since
 * `Util.make_components_hash` is not; nor is `hierarchical?` (`ldap.rb:255`),
 * as `URI::Generic`'s is not.
 *
 * @noRailsEquivalent PERMANENT — Ruby stdlib, not Rails: `URI::LDAP`
 * (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:23`) ships with the interpreter.
 */
export class LDAP extends Generic {
  /** `DEFAULT_PORT` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:26`). */
  static override readonly DEFAULT_PORT: number | null = 389;

  /** `COMPONENT` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:29-37`). */
  static override readonly COMPONENT: readonly string[] = Object.freeze([
    "scheme",
    "host",
    "port",
    "dn",
    "attributes",
    "scope",
    "filter",
    "extensions",
  ]);

  /** `SCOPE_ONE` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:47`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static readonly SCOPE_ONE = "one";
  /** `SCOPE_SUB` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:48`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static readonly SCOPE_SUB = "sub";
  /** `SCOPE_BASE` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:49`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static readonly SCOPE_BASE = "base";
  /** `SCOPE` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:46-50`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static readonly SCOPE: readonly string[] = Object.freeze([
    LDAP.SCOPE_ONE,
    LDAP.SCOPE_SUB,
    LDAP.SCOPE_BASE,
  ]);

  protected _dn!: string | null;
  protected _attributes!: string | null;
  protected _scope!: string | null;
  protected _filter!: string | null;
  protected _extensions!: string | null;

  /** `initialize` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:108-117`). */
  constructor(...arg: ConstructorParameters<typeof Generic>) {
    super(...arg);

    if (this._fragment != null) {
      throw new InvalidURIError("bad LDAP URL");
    }

    this.parseDn();
    this.parseQuery();
  }

  /** `parse_dn` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:120-123`). */
  private parseDn(): void {
    if (this._path == null) throw new InvalidURIError("bad LDAP URL");
    this._dn = this._path.length >= 1 ? this._path.slice(1) : null;
  }

  /** `parse_query` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:128-142`). */
  private parseQuery(): void {
    this._attributes = null;
    this._scope = null;
    this._filter = null;
    this._extensions = null;

    if (this._query != null) {
      const [attrs, scope, filter, extensions] = this._query.split("?");

      if (attrs != null && attrs.length > 0) this._attributes = attrs;
      if (scope != null && scope.length > 0) this._scope = scope;
      if (filter != null && filter.length > 0) this._filter = filter;
      if (extensions != null && extensions.length > 0) this._extensions = extensions;
    }
  }

  /** `build_path_query` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:146-155`). */
  private buildPathQuery(): void {
    if (this._dn == null) throw new TypeError("no implicit conversion of nil into String");
    this._path = "/" + this._dn;

    const query: (string | null)[] = [];
    for (const x of [this._extensions, this._filter, this._scope, this._attributes]) {
      if (x == null && query.length === 0) continue;
      query.unshift(x);
    }
    this._query = query.map((x) => x ?? "").join("?");
  }

  /** `dn` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:159-161`).
   *
   * @noRailsEquivalent PERMANENT
   */
  get dn(): string | null {
    return this._dn;
  }

  /** `set_dn` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:164-168`). */
  protected setDn(val: string | null): string | null {
    this._dn = val;
    this.buildPathQuery();
    return this._dn;
  }

  /** `dn=` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:172-175`). */
  set dn(val: string | null) {
    this.setDn(val);
  }

  /** `attributes` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:178-180`). */
  get attributes(): string | null {
    return this._attributes;
  }

  /** `set_attributes` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:183-187`). */
  protected setAttributes(val: string | null): string | null {
    this._attributes = val;
    this.buildPathQuery();
    return this._attributes;
  }

  /** `attributes=` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:191-194`). */
  set attributes(val: string | null) {
    this.setAttributes(val);
  }

  /** `scope` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:197-199`). */
  get scope(): string | null {
    return this._scope;
  }

  /** `set_scope` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:202-206`). */
  protected setScope(val: string | null): string | null {
    this._scope = val;
    this.buildPathQuery();
    return this._scope;
  }

  /** `scope=` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:210-213`). */
  set scope(val: string | null) {
    this.setScope(val);
  }

  /** `filter` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:216-218`). */
  get filter(): string | null {
    return this._filter;
  }

  /** `set_filter` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:221-225`). */
  protected setFilter(val: string | null): string | null {
    this._filter = val;
    this.buildPathQuery();
    return this._filter;
  }

  /** `filter=` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:229-232`). */
  set filter(val: string | null) {
    this.setFilter(val);
  }

  /** `extensions` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:235-237`). */
  get extensions(): string | null {
    return this._extensions;
  }

  /** `set_extensions` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:240-244`). */
  protected setExtensions(val: string | null): string | null {
    this._extensions = val;
    this.buildPathQuery();
    return this._extensions;
  }

  /** `extensions=` (`vendor/ruby/v3.3.11/lib/uri/ldap.rb:248-251`). */
  set extensions(val: string | null) {
    this.setExtensions(val);
  }
}

URI.registerScheme("LDAP", LDAP);

classpaths.set(LDAP, { path: "URI::LDAP", permanent: true });
