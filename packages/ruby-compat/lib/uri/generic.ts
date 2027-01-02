import { classpaths } from "../classpath.js";
import { b } from "../string/b.js";
import { ArgumentError } from "../argument-error.js";
import { rbEql, rbEqual } from "../rb-equal.js";
import { rbHash } from "../rb-hash.js";

import {
  BadURIError,
  DEFAULT_PARSER,
  InvalidComponentError,
  InvalidURIError,
  URI,
} from "./common.js";
import { rbObjDup } from "../include.js";
import { rbStrToI } from "../string/convert.js";
import { IPAddr } from "../ipaddr.js";
import { warn } from "../kernel-warn.js";
import { env as ENV } from "../process-adapter.js";
import { IPSocket, SocketError } from "../socket.js";
import type { RFC2396Parser } from "./rfc2396-parser.js";
import type { RFC3986Parser } from "./rfc3986-parser.js";

/**
 * `URI::Generic` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:21`), the base class of every
 * scheme class and what `URI.parse` answers for a scheme it does not know.
 * Only the members trails sends are ported: the component readers and their
 * mutable setters, `merge` and the private helpers it reaches through. The
 * unsent ones are not, and the list is exhaustive: `build2` (`generic.rb:78`),
 * `registry` and its `check_` / `set_` / `=` trio
 * (`generic.rb:252,750,755,760`),
 * `escape_userpass` (`generic.rb:551`),
 * `decoded_user` / `decoded_password` (`generic.rb:584,589`),
 * `hierarchical?` (`generic.rb:976`), `merge!` (`generic.rb:1096`), `route_from_path` / `route_from0` /
 * `route_from` / `route_to` (`generic.rb:1167,1206,1274,1314`), `select`
 * (`generic.rb:1452`), `coerce`
 * (`generic.rb:1486`), `replace!` (`generic.rb:299`), and `find_proxy` /
 * `use_proxy?` (`generic.rb:1512,1578`).
 *
 * @noRailsEquivalent PERMANENT — Ruby stdlib, not Rails: `URI::Generic`
 * (`vendor/ruby/v3.3.11/lib/uri/generic.rb:21`) ships with the interpreter.
 */
export class Generic {
  /** `DEFAULT_PORT` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:27`). */
  static readonly DEFAULT_PORT: number | null = null;

  /**
   * `COMPONENT` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:46-52`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static readonly COMPONENT: readonly string[] = Object.freeze([
    "scheme",
    "userinfo",
    "host",
    "port",
    "registry",
    "path",
    "opaque",
    "query",
    "fragment",
  ]);

  /**
   * `self.component` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:57`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static component(): readonly string[] {
    return this.COMPONENT;
  }

  /**
   * `self.build` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:116-137`): the
   * components as an Array in `COMPONENT` order or a Hash keyed by them,
   * passed to `new` with the default parser and `arg_check` on.
   *
   * @noRailsEquivalent PERMANENT
   */
  static build(args: unknown[] | Record<string, unknown>): Generic {
    let tmp: unknown[];
    if (Array.isArray(args) && args.length === Generic.COMPONENT.length) {
      tmp = [...args];
    } else if (args != null && typeof args === "object" && !Array.isArray(args)) {
      tmp = Generic.COMPONENT.map((c) => (Object.hasOwn(args, c) ? args[c] : null));
    } else {
      const component = Generic.COMPONENT;
      throw new ArgumentError(
        `expected Array of or Hash of components of Class (${component.join(", ")})`,
      );
    }

    tmp.push(null);
    tmp.push(true);
    return new (this as unknown as new (...a: unknown[]) => Generic)(...tmp);
  }

  /** `self.default_port` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:32`). */
  static get defaultPort(): number | null {
    return this.DEFAULT_PORT;
  }

  /** `default_port` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:39`). */
  get defaultPort(): number | null {
    return (this.constructor as typeof Generic).defaultPort;
  }

  protected _scheme: string | null = null;
  protected _user: string | null = null;
  protected _password: string | null = null;
  protected _host: string | null = null;
  protected _port: number | bigint | null = null;
  protected _path: string | null = null;
  protected _query: string | null = null;
  protected _opaque: string | null = null;
  protected _fragment: string | null = null;
  protected _parser: RFC2396Parser | RFC3986Parser | null;

  /** `initialize` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:169`). */
  constructor(
    scheme: string | null,
    userinfo: string | null,
    host: string | null,
    port: string | number | bigint | null,
    registry: string | null,
    path: string | null,
    opaque: string | null,
    query: string | null,
    fragment: string | null,
    parser: RFC2396Parser | RFC3986Parser = DEFAULT_PARSER,
    argCheck: boolean = false,
  ) {
    this._parser = parser === DEFAULT_PARSER ? null : parser;

    if (argCheck) {
      this.scheme = scheme;
      this.hostname = host;
      this.port = port;
      this.userinfo = userinfo;
      this.path = path;
      this.query = query;
      this.opaque = opaque;
      this.fragment = fragment;
    } else {
      this.setScheme(scheme);
      this.setHost(host);
      this.setPort(port);
      this.setUserinfo(userinfo);
      this.setPath(path);
      this.query = query;
      this.setOpaque(opaque);
      this.fragment = fragment;
    }

    if (registry != null) {
      throw new InvalidURIError(
        `the scheme ${this._scheme} does not accept registry part: ${registry} (or bad hostname?)`,
      );
    }

    if (this._path == null && this._opaque == null) this.setPath("");
    if (this.defaultPort != null && this._port == null) this.setPort(this.defaultPort);
  }

  /** `scheme` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:221`). */
  get scheme(): string | null {
    return this._scheme;
  }

  /** `host` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:243`). */
  get host(): string | null {
    return this._host;
  }

  /**
   * `hostname` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:668`).
   *
   * @noRailsEquivalent PERMANENT
   */
  get hostname(): string | null {
    const v = this.host;
    return v != null && v.startsWith("[") && v.endsWith("]") ? v.slice(1, -1) : v;
  }

  /** `port` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:250`). */
  get port(): number | bigint | null {
    return this._port;
  }

  /** `path` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:260`). */
  get path(): string | null {
    return this._path;
  }

  /** `query` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:266`). */
  get query(): string | null {
    return this._query;
  }

  /**
   * `opaque` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:277`).
   *
   * @noRailsEquivalent PERMANENT
   */
  get opaque(): string | null {
    return this._opaque;
  }

  /**
   * `fragment` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:283`).
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib, not Rails:
   * `URI::Generic#fragment` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:283`).
   */
  get fragment(): string | null {
    return this._fragment;
  }

  /** `parser` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:289`). */
  get parser(): RFC2396Parser | RFC3986Parser {
    return this._parser ?? DEFAULT_PARSER;
  }

  /**
   * `check_scheme` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:320`).
   * @internal
   */
  protected checkScheme(v: string | null): boolean {
    if (v != null && !this.parser.regexp.SCHEME.test(v)) {
      throw new InvalidComponentError(`bad component(expected scheme component): ${v}`);
    }

    return true;
  }

  /** `set_scheme` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:334`). */
  protected setScheme(v: string | null): void {
    this._scheme = v?.toLowerCase() ?? null;
  }

  /** `scheme=` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:360`). */
  set scheme(v: string | null) {
    this.checkScheme(v);
    this.setScheme(v);
  }

  /**
   * `check_userinfo` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:375`).
   * @internal
   */
  protected checkUserinfo(user: string | null, password: string | null = null): true {
    if (password == null) {
      [user, password] = this.splitUserinfo(user);
    }
    this.checkUser(user);
    this.checkPassword(password, user);

    return true;
  }

  /**
   * `check_user` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:393`).
   * @internal
   */
  protected checkUser(v: string | null): boolean | null {
    if (this._opaque != null) {
      throw new InvalidURIError("can not set user with opaque");
    }

    if (v == null) return v;

    if (!this.parser.regexp.USERINFO.test(v)) {
      throw new InvalidComponentError(
        `bad component(expected userinfo component or user component): ${v}`,
      );
    }

    return true;
  }

  /**
   * `check_password` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:417`).
   * @internal
   */
  protected checkPassword(v: string | null, user: string | null = this._user): boolean | null {
    if (this._opaque != null) {
      throw new InvalidURIError("can not set password with opaque");
    }
    if (v == null) return v;

    if (user == null) {
      throw new InvalidURIError("password component depends user component");
    }

    if (!this.parser.regexp.USERINFO.test(v)) {
      throw new InvalidComponentError("bad password component");
    }

    return true;
  }

  /**
   * `userinfo=` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:441`).
   *
   * @noRailsEquivalent PERMANENT
   */
  set userinfo(userinfo: string | null) {
    if (userinfo == null) {
      return;
    }
    this.checkUserinfo(userinfo);
    this.setUserinfo(userinfo);
  }

  /** `set_userinfo` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:509`). */
  protected setUserinfo(
    user: string | null,
    password: string | null = null,
  ): [string | null, string | null] | null {
    if (password == null) {
      [user, password] = this.splitUserinfo(user);
    }
    this._user = user;
    this._password = password;

    return [this._user, this._password];
  }

  /** `split_userinfo` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:542`). */
  private splitUserinfo(ui: string | null): [string | null, string | null] {
    if (ui == null) return [null, null];
    const i = ui.indexOf(":");
    const [user, password] = i < 0 ? [ui, null] : [ui.slice(0, i), ui.slice(i + 1)];

    return [ui === "" ? null : user, password];
  }

  /**
   * `userinfo` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:557`) — `user`, or
   * `user:password` where both are set.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib, not Rails:
   * `URI::Generic#userinfo` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:557`).
   */
  get userinfo(): string | null {
    if (this._user == null) {
      return null;
    } else if (this._password == null) {
      return this._user;
    } else {
      return this._user + ":" + this._password;
    }
  }

  /**
   * `user` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:568`).
   *
   * @noRailsEquivalent PERMANENT
   */
  get user(): string | null {
    return this._user;
  }

  /**
   * `user=` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:471`).
   *
   * @noRailsEquivalent PERMANENT
   */
  set user(user: string | null) {
    this.checkUser(user);
    this.setUser(user);
  }

  /**
   * `set_user` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:524`).
   * @internal
   */
  protected setUser(v: string | null): string | null {
    this.setUserinfo(v, null);
    return v;
  }

  /**
   * `password` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:573`).
   *
   * @noRailsEquivalent PERMANENT
   */
  get password(): string | null {
    return this._password;
  }

  /**
   * `password=` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:498`).
   *
   * @noRailsEquivalent PERMANENT
   */
  set password(password: string | null) {
    this.checkPassword(password);
    this.setPassword(password);
  }

  /**
   * `set_password` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:534`).
   * @internal
   */
  protected setPassword(v: string | null): string | null {
    this._password = v;
    return v;
  }

  /** `authority` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:579`) — the array of user,
   *  password, host and port, or `nil` when none of them is set. */
  get authority(): [string | null, string | null, string | null, number | bigint | null] | null {
    if (this._user != null || this._password != null || this._host != null || this._port != null) {
      return [this._user, this._password, this._host, this._port];
    }
    return null;
  }

  /**
   * `check_host` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:600`).
   * @internal
   */
  protected checkHost(v: string | null): boolean | null {
    if (v == null) return v;

    if (this._opaque != null) {
      throw new InvalidURIError("can not set host with registry or opaque");
    } else if (!this.parser.regexp.HOST.test(v)) {
      throw new InvalidComponentError(`bad component(expected host component): ${v}`);
    }

    return true;
  }

  /** `set_host` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:619`). */
  protected setHost(v: string | null): void {
    this._host = v;
  }

  /** `set_authority` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:626`). */
  protected setAuthority(
    user: string | null,
    password: string | null,
    host: string | null,
    port: number | bigint | null = null,
  ): void {
    [this._user, this._password, this._host, this._port] = [
      user,
      password,
      host,
      port ?? this.defaultPort,
    ];
  }

  /**
   * `hostname=` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:685`).
   *
   * @noRailsEquivalent PERMANENT
   */
  set hostname(v: string | null) {
    if (!(v?.startsWith("[") && v?.endsWith("]")) && v != null && v.includes(":")) v = `[${v}]`;
    this.host = v;
  }

  /** `host=` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:652`). */
  set host(v: string | null) {
    this.checkHost(v);
    this.setHost(v);
    this.setUserinfo(null);
  }

  /** `check_port` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:697`). */
  private checkPort(v: string | number | bigint | null): boolean | null {
    if (v == null) return v;

    if (this._opaque != null) {
      throw new InvalidURIError("can not set port with registry or opaque");
    } else if (typeof v === "string" && !this.parser.regexp.PORT.test(v)) {
      throw new InvalidComponentError(
        `bad component(expected port component): ${JSON.stringify(v)}`,
      );
    }

    return true;
  }

  /**
   * `set_port` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:716`).
   */
  protected setPort(v: string | number | bigint | null): void {
    if (v != null && typeof v === "string") v = v === "" ? null : rbStrToI(v);
    this._port = v;
  }

  /** `port=` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:743`). */
  set port(v: string | number | bigint | null) {
    this.checkPort(v);
    this.setPort(v);
    this.setUserinfo(null);
  }

  /**
   * `check_path` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:772`).
   * @internal
   */
  protected checkPath(v: string | null): unknown {
    if (v != null && this._opaque != null) {
      throw new InvalidURIError("path conflicts with opaque");
    }

    if (this._scheme != null && this._scheme !== "ftp") {
      if (v != null && v !== "" && !this.parser.regexp.ABS_PATH.test(v)) {
        throw new InvalidComponentError(`bad component(expected absolute path component): ${v}`);
      }
    } else {
      if (
        v != null &&
        v !== "" &&
        !this.parser.regexp.ABS_PATH.test(v) &&
        !this.parser.regexp.REL_PATH.test(v)
      ) {
        throw new InvalidComponentError(`bad component(expected relative path component): ${v}`);
      }
    }

    return true;
  }

  /** `set_path` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:804`). */
  protected setPath(v: string | null): void {
    this._path = v;
  }

  /** `path=` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:830`). */
  set path(v: string | null) {
    this.checkPath(v);
    this.setPath(v);
  }

  /** `query=` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:854`). */
  set query(v: string | null) {
    if (v == null) {
      this._query = null;
      return;
    }
    if (this._opaque != null) throw new InvalidURIError("query conflicts with opaque");

    v = v.replace(/[\t\r\n]/g, "");
    const invalid = /(%[^0-9a-fA-F][^0-9a-fA-F])/.exec(v);
    if (invalid) throw new InvalidURIError(`invalid percent escape: ${invalid[1]}`);
    this._query = v.replace(/(?!%[0-9a-fA-F]{2}|[!$-&(-;=?-_a-~])[\s\S]/g, (c) => {
      let out = "";
      for (const byte of b(c)) {
        out += `%${byte.toString(16).toUpperCase().padStart(2, "0")}`;
      }
      return out;
    });
  }

  /** `set_opaque` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:898`). */
  protected setOpaque(v: string | null): void {
    this._opaque = v;
  }

  /**
   * `opaque=` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:916`).
   *
   * @noRailsEquivalent PERMANENT
   */
  set opaque(v: string | null) {
    this.checkOpaque(v);
    this.setOpaque(v);
  }

  /** `check_opaque` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:876`). */
  private checkOpaque(v: string | null): boolean | null {
    if (v == null) return v;

    if (this._host != null || this._port != null || this._user != null || this._path != null) {
      throw new InvalidURIError("can not set opaque with host, port, userinfo or path");
    } else if (!this.parser.regexp.OPAQUE?.test(v)) {
      throw new InvalidComponentError(`bad component(expected opaque component): ${v}`);
    }

    return true;
  }

  /** `fragment=` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:944`). */
  set fragment(v: string | null) {
    if (v == null) {
      this._fragment = null;
      return;
    }

    v = v.replace(/[\t\r\n]/g, "");
    this._fragment = v.replace(/(?!%[0-9a-fA-F]{2}|[!-~])[\s\S]/g, (c) => {
      let out = "";
      for (const byte of b(c)) {
        out += `%${byte.toString(16).toUpperCase().padStart(2, "0")}`;
      }
      return out;
    });
  }

  /**
   * `component` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:313`).
   *
   * @noRailsEquivalent PERMANENT
   */
  component(): readonly string[] {
    return (this.constructor as typeof Generic).component();
  }

  /**
   * `normalize` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:1331`).
   *
   * @noRailsEquivalent PERMANENT
   */
  normalize(): this {
    const uri = rbObjDup(this);
    uri.normalizeBang();
    return uri;
  }

  /**
   * `normalize!` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:1340`).
   *
   * @noRailsEquivalent PERMANENT
   */
  normalizeBang(): void {
    if (this.path === "") {
      this.setPath("/");
    }
    if (this.scheme != null && this.scheme !== this.scheme.toLowerCase()) {
      this.setScheme(this.scheme.toLowerCase());
    }
    if (this.host != null && this.host !== this.host.toLowerCase()) {
      this.setHost(this.host.toLowerCase());
    }
  }

  /**
   * `==` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:1396`): the same class, and equal
   * `component_ary`s once both sides are normalized.
   *
   * @noRailsEquivalent PERMANENT
   */
  equals(oth: unknown): boolean {
    if (this.constructor === (oth as object | null)?.constructor) {
      return rbEqual(this.normalize().componentAry(), (oth as Generic).normalize().componentAry());
    } else {
      return false;
    }
  }

  /**
   * `hash` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:1404`).
   *
   * @noRailsEquivalent PERMANENT
   */
  hash(): number {
    return rbHash(this.componentAry());
  }

  /**
   * `eql?` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:1408`): unlike `==`, it does
   * not normalize.
   *
   * @noRailsEquivalent PERMANENT
   */
  eql(oth: unknown): boolean {
    return (
      this.constructor === (oth as object | null)?.constructor &&
      rbEqual(this.parser, (oth as Generic).parser) &&
      rbEql(this.componentAry(), (oth as Generic).componentAry())
    );
  }

  /**
   * `component_ary` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:1428`).
   * @internal
   */
  protected componentAry(): unknown[] {
    return this.component().map((x) => (this as unknown as Record<string, unknown>)[x]);
  }

  /**
   * `inspect` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:1463`). Every scheme class
   * lives under `URI`, so the class is named with that prefix.
   *
   * @noRailsEquivalent PERMANENT
   */
  inspect(): string {
    return `#<URI::${this.constructor.name} ${this.toString()}>`;
  }

  /**
   * `absolute?` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:987`).
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib, not Rails:
   * `URI::Generic#absolute?` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:987`).
   */
  isAbsolute(): boolean {
    if (this._scheme != null) {
      return true;
    } else {
      return false;
    }
  }

  /**
   * `relative?` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:999`).
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib, not Rails:
   * `URI::Generic#relative?` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:999`).
   */
  isRelative(): boolean {
    return !this.isAbsolute();
  }

  /** `split_path` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:1006`) — Ruby's
   *  `String#split("/", -1)` keeps trailing empties and answers `[]` for `""`,
   *  neither of which JS's `String#split` does. */
  private splitPath(path: string): string[] {
    return path === "" ? [] : path.split("/");
  }

  /** `merge_path` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:1015`). */
  private mergePath(base: string, rel: string): string {
    const basePath = this.splitPath(base);
    const relPath = this.splitPath(rel);

    if (basePath[basePath.length - 1] === "..") basePath.push("");
    let i: number;
    while ((i = basePath.indexOf("..")) >= 0) {
      basePath.splice(i - 1, 2);
    }

    const first = relPath[0];
    if (first != null && first === "") {
      basePath.length = 0;
      relPath.shift();
    }

    const last = relPath[relPath.length - 1];
    if (last === "." || last === "..") relPath.push("");
    for (let j = relPath.length - 1; j >= 0; j--) {
      if (relPath[j] === ".") relPath.splice(j, 1);
    }

    const tmp: string[] = [];
    for (const x of relPath) {
      if (x === ".." && !(tmp.length === 0 || tmp[tmp.length - 1] === "..")) {
        tmp.pop();
      } else {
        tmp.push(x);
      }
    }

    let addTrailerSlash = tmp.length > 0;
    if (basePath.length === 0) {
      basePath.push("");
    } else if (addTrailerSlash) {
      basePath.pop();
    }
    let x: string | undefined;
    while ((x = tmp.shift()) !== undefined) {
      if (x === "..") {
        if (basePath.length > 1) basePath.pop();
      } else {
        basePath.push(x);
        for (const t of tmp) basePath.push(t);
        addTrailerSlash = false;
        break;
      }
    }
    if (addTrailerSlash) basePath.push("");

    return basePath.join("/");
  }

  /** `merge` / `+` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:1124`). */
  merge(oth: Generic | string): Generic {
    const rel = this.parser.convertToUri(oth);

    if (rel.isAbsolute()) {
      return rel;
    }

    if (!this.isAbsolute()) {
      throw new BadURIError("both URI are relative");
    }

    const base = rbObjDup(this);

    const authority = rel.authority;

    if ((rel.path == null || rel.path === "") && authority == null && rel.query == null) {
      if (rel.fragment != null) base.fragment = rel.fragment;
      return base;
    }

    base.query = null;
    base.fragment = null;

    if (authority != null) {
      base.setAuthority(...authority);
      base.setPath(rel.path);
    } else if (base.path != null && rel.path != null) {
      base.setPath(this.mergePath(base.path, rel.path));
    }

    if (rel.query != null) base.query = rel.query;
    if (rel.fragment != null) base.fragment = rel.fragment;

    return base;
  }

  /**
   * `find_proxy` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:1512-1576`). The
   * `IPSocket.getaddress` lookup is the adapter's resolver, so the method is
   * awaited.
   *
   * @noRailsEquivalent PERMANENT
   */
  async findProxy(
    env: Readonly<Record<string, string | undefined>> = ENV,
  ): Promise<Generic | null> {
    if (this.isRelative()) throw new BadURIError(`relative URI: ${this.toString()}`);
    let name = this.scheme!.toLowerCase() + "_proxy";
    let proxyUri: string | null | undefined;
    if (name === "http_proxy" && "REQUEST_METHOD" in env) {
      const pairs = Object.entries(env).filter(([k]) => /^http_proxy$/i.test(k));
      switch (pairs.length) {
        case 0:
          proxyUri = null;
          break;
        case 1: {
          const [k] = pairs.shift()!;
          if (k === "http_proxy" && env[k.toUpperCase()] == null) {
            proxyUri = env[name];
          } else {
            proxyUri = null;
          }
          break;
        }
        default:
          proxyUri = env[name];
      }
      if (!proxyUri) {
        proxyUri = env[`CGI_${name.toUpperCase()}`];
      }
    } else if (name === "http_proxy") {
      if (!(proxyUri = env[name])) {
        if ((proxyUri = env[name.toUpperCase()])) {
          warn("The environment variable HTTP_PROXY is discouraged.  Use http_proxy.", {
            uplevel: 1,
          });
        }
      }
    } else {
      proxyUri = env[name] || env[name.toUpperCase()];
    }

    if (proxyUri == null || proxyUri.length === 0) {
      return null;
    }

    let addr: string | null = null;
    if (this.hostname) {
      try {
        addr = await IPSocket.getaddress(this.hostname);
        if (/^127\.|^::1$/.test(addr)) return null;
      } catch (e) {
        if (!(e instanceof SocketError)) throw e;
      }
    }

    name = "no_proxy";
    let noProxy: string | undefined;
    if ((noProxy = env[name] || env[name.toUpperCase()])) {
      if (!Generic.isUseProxy(this.hostname!, addr, this.port, noProxy)) return null;
    }
    return URI.parse(proxyUri);
  }

  /**
   * `self.use_proxy?` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:1578-1597`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static isUseProxy(
    hostname: string,
    addr: string | null,
    port: number | bigint | string | null,
    noProxy: string,
  ): boolean {
    hostname = hostname.toLowerCase();
    const dothostname = `.${hostname}`;
    for (const [, pHost, pPort] of noProxy.matchAll(/([^:,\s]+)(?::(\d+))?/g)) {
      if (pPort === undefined || rbEqual(port, rbStrToI(pPort))) {
        if (pHost.startsWith(".")) {
          if (hostname.endsWith(pHost.toLowerCase())) return false;
        } else {
          if (dothostname.endsWith(`.${pHost.toLowerCase()}`)) return false;
        }
        if (addr) {
          try {
            if (new IPAddr(pHost).includes(addr)) return false;
          } catch (e) {
            if (e instanceof IPAddr.InvalidAddressError) continue;
            throw e;
          }
        }
      }
    }
    return true;
  }

  /** `to_s` (`vendor/ruby/v3.3.11/lib/uri/generic.rb:1355`). */
  toString(): string {
    let str = "";
    if (this._scheme != null) {
      str += this._scheme;
      str += ":";
    }

    if (this._opaque != null) {
      str += this._opaque;
    } else {
      if (this._host != null || ["file", "postgres"].includes(this._scheme!)) {
        str += "//";
      }
      if (this.userinfo != null) {
        str += this.userinfo;
        str += "@";
      }
      if (this._host != null) {
        str += this._host;
      }
      if (this._port != null && this._port !== this.defaultPort) {
        str += ":";
        str += String(this._port);
      }
      str += this._path;
      if (this._query != null) {
        str += "?";
        str += this._query;
      }
    }
    if (this._fragment != null) {
      str += "#";
      str += this._fragment;
    }
    return str;
  }
}

classpaths.set(Generic, { path: "URI::Generic", permanent: true });
