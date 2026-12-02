import { Addressable as AddressableSeat } from "./namespaces.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { rbObjClassname } from "@blazetrails/ruby-compat/object";
import "./constants.generated.js";

type QueryValue = string | number | boolean | null | undefined | (string | number | boolean)[];
type QueryPair = [string, QueryValue?];

const CharacterClasses = {
  ALPHA: "a-zA-Z",
  DIGIT: "0-9",
  GEN_DELIMS: "\\:\\/\\?\\#\\[\\]\\@",
  SUB_DELIMS: "\\!\\$\\&\\'\\(\\)\\*\\+\\,\\;\\=",
  get RESERVED(): string {
    return this.GEN_DELIMS + this.SUB_DELIMS;
  },
  get UNRESERVED(): string {
    return this.ALPHA + this.DIGIT + "\\-\\.\\_\\~";
  },
  get RESERVED_AND_UNRESERVED(): string {
    return this.RESERVED + this.UNRESERVED;
  },
};

const CharacterClassesRegexps = {
  RESERVED_AND_UNRESERVED: new RegExp(`[^${CharacterClasses.RESERVED_AND_UNRESERVED}]`),
  UNRESERVED: new RegExp(`[^${CharacterClasses.UNRESERVED}]`),
};

const EMPTY_STR = "";

const URIREGEX = /^(([^:/?#]+):)?(\/\/([^/?#]*))?([^?#]*)(\?([^#]*))?(#(.*))?$/m;

const NORMPATH = /^(?!\/)[^/:]*:.*$/m;

const SEQUENCE_ENCODING_TABLE = Array.from({ length: 256 }, (_, byte) =>
  byte.toString(16).padStart(2, "0"),
);

const SEQUENCE_UPCASED_PERCENT_ENCODING_TABLE = Array.from(
  { length: 256 },
  (_, byte) => `%${byte.toString(16).toUpperCase().padStart(2, "0")}`,
);

function toStr(value: unknown): string {
  if (typeof value === "string") return value;
  const toStr_ = (value as { toStr?: () => string } | null)?.toStr;
  if (typeof toStr_ === "function") return toStr_.call(value);
  throw new TypeError(`Can't convert ${rbObjClassname(value)} into String.`);
}

export interface URIOptions {
  scheme?: string | null;
  user?: string | null;
  password?: string | null;
  host?: string | null;
  port?: string | number | null;
  path?: string | null;
  query?: string | null;
  queryValues?: Record<string, QueryValue> | QueryPair[] | null;
  fragment?: string | null;
}

export class URI {
  static readonly InvalidURIError = class InvalidURIError extends StandardError {};

  static readonly CharacterClasses = CharacterClasses;
  static readonly CharacterClassesRegexps = CharacterClassesRegexps;

  static readonly SLASH = "/";

  static parse(uri: URI | string | { toStr(): string } | null | undefined): URI | null {
    if (uri == null) return null;
    if (uri instanceof this) return rbObjDup(uri);

    const str = toStr(uri);

    const fragments = str.match(URIREGEX)!;
    const scheme = fragments[2] ?? null;
    const authority = fragments[4] ?? null;
    const path = fragments[5] ?? null;
    const query = fragments[7] ?? null;
    const fragment = fragments[9] ?? null;
    let user: string | null = null;
    let password: string | null = null;
    let host: string | null = null;
    let port: string | null = null;
    if (authority != null) {
      const userinfo = authority.match(/^([^[\]]*)@/m)?.[1] ?? null;
      if (userinfo != null) {
        user = userinfo.trim().match(/^([^:]*):?/m)?.[1] ?? null;
        password = userinfo.trim().match(/:(.*)$/m)?.[1] ?? null;
      }

      host = authority.replace(/^([^[\]]*)@/m, EMPTY_STR).replace(/:([^:@[\]]*?)$/m, EMPTY_STR);

      port = authority.match(/:([^:@[\]]*?)$/m)?.[1] ?? null;
      if (port === EMPTY_STR) port = null;
    }

    return new this({ scheme, user, password, host, port, path, query, fragment });
  }

  static encodeComponent(
    component: unknown,
    characterClass: string | RegExp = CharacterClassesRegexps.RESERVED_AND_UNRESERVED,
    upcaseEncoded = "",
  ): string | null {
    if (component == null) return null;

    if (typeof component !== "string") {
      if (typeof component === "number" || typeof component === "boolean") {
        component = String(component);
      } else {
        component = toStr(component);
      }
    }

    if (typeof characterClass !== "string" && !(characterClass instanceof RegExp)) {
      throw new TypeError(`Expected String or Regexp, got ${String(characterClass)}`);
    }
    if (typeof characterClass === "string") {
      characterClass = new RegExp(`[^${characterClass}]`);
    }
    const re = new RegExp(characterClass.source, characterClass.flags.replace(/[gy]/g, ""));
    let out = "";
    for (const byte of new TextEncoder().encode(component as string)) {
      const char = String.fromCharCode(byte);
      out += byte >= 0x80 || re.test(char) ? SEQUENCE_UPCASED_PERCENT_ENCODING_TABLE[byte] : char;
    }
    component = out;
    if (upcaseEncoded.length > 0) {
      const upcaseEncodedChars = [...new TextEncoder().encode(upcaseEncoded)].map(
        (byte) => SEQUENCE_ENCODING_TABLE[byte],
      );
      component = (component as string).replace(
        new RegExp(`%(${upcaseEncodedChars.join("|")})`, "g"),
        (m) => m.toUpperCase(),
      );
    }

    return component as string;
  }

  static unencode(
    uri: unknown,
    returnType: typeof String | typeof URI = String,
    leaveEncoded = "",
  ): string | URI | null {
    if (uri == null) return null;

    const str = toStr(uri);
    if (returnType !== String && returnType !== URI) {
      throw new TypeError(`Expected Class (String or Addressable::URI), got ${String(returnType)}`);
    }

    const source = new TextEncoder().encode(str);
    const bytes: number[] = [];
    for (let i = 0; i < source.length; i++) {
      const b = source[i];
      if (
        b === 0x25 &&
        i + 2 < source.length &&
        /^[0-9a-f]{2}$/i.test(String.fromCharCode(source[i + 1], source[i + 2]))
      ) {
        const c = parseInt(String.fromCharCode(source[i + 1], source[i + 2]), 16);
        if (leaveEncoded.includes(String.fromCharCode(c))) {
          bytes.push(b, source[i + 1], source[i + 2]);
        } else {
          bytes.push(c);
        }
        i += 2;
      } else {
        bytes.push(b);
      }
    }
    const result = new TextDecoder().decode(new Uint8Array(bytes));

    if (returnType === String) {
      return result;
    } else {
      return URI.parse(result);
    }
  }

  static unencodeComponent(
    uri: unknown,
    returnType: typeof String | typeof URI = String,
    leaveEncoded = "",
  ): string | URI | null {
    return URI.unencode(uri, returnType, leaveEncoded);
  }

  private _scheme: string | null = null;
  private _user: string | null = null;
  private _password: string | null = null;
  private _host: string | null = null;
  private _port: number | null = null;
  private _path: string = EMPTY_STR;
  private _query: string | null = null;
  private _fragment: string | null = null;

  constructor(options: URIOptions = {}) {
    if (options.scheme != null) this.scheme = options.scheme;
    if (options.user != null) this.user = options.user;
    if (options.password != null) this.password = options.password;
    if (options.host != null) this.host = options.host;
    if (options.port != null) this.port = options.port;
    if (options.path != null) this.path = options.path;
    if (options.query != null) this.query = options.query;
    if (options.queryValues != null) {
      this.setQueryValues(options.queryValues);
    }
    if (options.fragment != null) this.fragment = options.fragment;

    this.toString();
  }

  get scheme(): string | null {
    return this._scheme;
  }

  set scheme(newScheme: string | null) {
    if (newScheme != null && typeof newScheme !== "string") toStr(newScheme);
    if (newScheme === "") newScheme = null;
    this._scheme = newScheme;
  }

  normalizedScheme(): string | null {
    if (!this.scheme) return null;
    if (/^\s*ssh\+svn\s*$/im.test(this.scheme)) return "svn+ssh";
    return this.scheme.trim().toLowerCase();
  }

  get user(): string | null {
    return this._user;
  }

  set user(newUser: string | null) {
    this._user = newUser == null ? null : toStr(newUser);
    if (this._password != null && this._user == null) this._user = EMPTY_STR;
  }

  get password(): string | null {
    return this._password;
  }

  set password(newPassword: string | null) {
    this._password = newPassword == null ? null : toStr(newPassword);
    if (this._password != null && this._user == null) this._user = EMPTY_STR;
  }

  userinfo(): string | null {
    const currentUser = this.user;
    const currentPassword = this.password;
    if (currentUser == null && currentPassword == null) return null;
    if (currentUser != null && currentPassword != null) {
      return `${currentUser}:${currentPassword}`;
    } else if (currentUser != null && currentPassword == null) {
      return currentUser;
    }
    return null;
  }

  get host(): string | null {
    return this._host;
  }

  set host(newHost: string | null) {
    this._host = newHost == null ? null : toStr(newHost);
  }

  authority(): string | null {
    if (this.host == null) return null;
    let authority = "";
    const userinfo = this.userinfo();
    if (userinfo != null) {
      authority += `${userinfo}@`;
    }
    authority += this.host;
    if (this.port != null) {
      authority += `:${this.port}`;
    }
    return authority;
  }

  get port(): number | null {
    return this._port;
  }

  set port(newPort: string | number | null) {
    if (typeof newPort === "string") {
      newPort = URI.unencodeComponent(newPort) as string;
    }

    if (newPort != null && !/^\d+$/.test(String(newPort))) {
      throw new URI.InvalidURIError(`Invalid port number: ${JSON.stringify(newPort)}`);
    }

    const digits = String(newPort ?? "").replace(/^0+/, EMPTY_STR);
    if (digits.length > 5 || (digits.length === 5 && digits > "65535")) {
      throw new URI.InvalidURIError("Port number too large");
    }

    this._port = parseInt(digits || "0", 10);
    if (this._port === 0) this._port = null;
  }

  get path(): string {
    return this._path;
  }

  set path(newPath: string | null) {
    this._path = newPath == null ? EMPTY_STR : toStr(newPath);
    if (this._path !== "" && this._path[0] !== URI.SLASH && this.host != null) {
      this._path = `/${this._path}`;
    }
  }

  get query(): string | null {
    return this._query;
  }

  set query(newQuery: string | null) {
    this._query = newQuery == null ? null : toStr(newQuery);
  }

  queryValues(
    returnType: ObjectConstructor | ArrayConstructor = Object,
  ): Record<string, string | null> | QueryPair[] | null {
    if (returnType !== Object && returnType !== Array) {
      throw new ArgumentError("Invalid return type. Must be Hash or Array.");
    }
    if (this.query == null) return null;
    const queryScheme = this.normalizedScheme();
    const formEncoded = queryScheme == null || queryScheme === "http" || queryScheme === "https";
    const splitQuery = this.query
      .split("&")
      .filter((pair) => pair !== "")
      .map((pair): [string, string?] => {
        const i = pair.indexOf("=");
        return i === -1 ? [pair] : [pair.slice(0, i), pair.slice(i + 1)];
      });
    const hash: Record<string, string | null> = {};
    const array: QueryPair[] = [];
    for (const pair of splitQuery) {
      let key = pair[0];
      if (formEncoded) key = key.replaceAll("+", " ");
      pair[0] = URI.unencodeComponent(key) as string;
      if (pair[1] !== undefined) {
        let value = pair[1];
        if (formEncoded) value = value.replaceAll("+", " ");
        pair[1] = URI.unencodeComponent(value) as string;
      }
      if (returnType === Object) {
        hash[pair[0]] = pair[1] ?? null;
      } else {
        array.push(pair);
      }
    }
    return returnType === Object ? hash : array;
  }

  setQueryValues(newQueryValues: Record<string, QueryValue> | QueryPair[] | null): null | void {
    if (newQueryValues == null) {
      this.query = null;
      return null;
    }

    let pairs: QueryPair[];
    if (!Array.isArray(newQueryValues)) {
      if (typeof newQueryValues !== "object") {
        throw new TypeError(`Can't convert ${rbObjClassname(newQueryValues)} into Hash.`);
      }
      pairs = Object.entries(newQueryValues).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    } else {
      pairs = newQueryValues;
    }

    let buffer = "";
    for (const [key, value] of pairs) {
      const encodedKey = URI.encodeComponent(key, CharacterClassesRegexps.UNRESERVED);
      if (value == null) {
        buffer += `${encodedKey}&`;
      } else if (Array.isArray(value)) {
        for (const subValue of value) {
          const encodedValue = URI.encodeComponent(subValue, CharacterClassesRegexps.UNRESERVED);
          buffer += `${encodedKey}=${encodedValue}&`;
        }
      } else {
        const encodedValue = URI.encodeComponent(value, CharacterClassesRegexps.UNRESERVED);
        buffer += `${encodedKey}=${encodedValue}&`;
      }
    }
    this.query = buffer.slice(0, -1);
  }

  get fragment(): string | null {
    return this._fragment;
  }

  set fragment(newFragment: string | null) {
    this._fragment = newFragment == null ? null : toStr(newFragment);
  }

  toString(): string {
    if (this.scheme == null && this.path != null && this.path !== "" && NORMPATH.test(this.path)) {
      throw new URI.InvalidURIError(
        `Cannot assemble URI string with ambiguous path: '${this.path}'`,
      );
    }
    let uriString = "";
    if (this.scheme != null) uriString += `${this.scheme}:`;
    const authority = this.authority();
    if (authority != null) uriString += `//${authority}`;
    uriString += this.path ?? "";
    if (this.query != null) uriString += `?${this.query}`;
    if (this.fragment != null) uriString += `#${this.fragment}`;
    return uriString;
  }

  toStr(): string {
    return this.toString();
  }
}

AddressableSeat.URI = URI;
