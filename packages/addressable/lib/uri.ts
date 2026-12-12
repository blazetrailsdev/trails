import { Addressable as AddressableSeat } from "./namespaces.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { uniq } from "@blazetrails/ruby-compat/array";
import { FrozenError } from "@blazetrails/ruby-compat/frozen-error";
import { LocalJumpError } from "@blazetrails/ruby-compat/local-jump-error";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import {
  rbInspect,
  rbModToS,
  rbDeclareIvar,
  rbObjClassname,
  rbObjId,
  rbObjInstanceVariables,
  rbObjIvarGet,
  rbObjIvarSet,
  rbObjRespondTo,
} from "@blazetrails/ruby-compat/object";
import { sprintf } from "@blazetrails/ruby-compat/kernel-format";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import { constSet, rbObjDup } from "@blazetrails/ruby-compat/include";
import type { Coder } from "@blazetrails/ruby-compat/psych/coder";
import { downcase } from "@blazetrails/ruby-compat/string/case-mapping";
import { rbStrPartition } from "@blazetrails/ruby-compat/string/sub";
import { IDNA } from "./idna/pure.js";
import { UnicodeNormalization } from "./unicode-normalization.js";
import "./constants.generated.js";

type QueryValue = string | number | boolean | null | undefined | (string | number | boolean)[];
type QueryPair = [string, QueryValue?];
type Components = [
  string | null,
  string | null,
  string | null,
  string | null,
  number | null,
  string,
  string | null,
  string | null,
];

const ALPHA = "a-zA-Z";
const DIGIT = "0-9";
const GEN_DELIMS = "\\:\\/\\?\\#\\[\\]\\@";
const SUB_DELIMS = "\\!\\$\\&\\'\\(\\)\\*\\+\\,\\;\\=";
const RESERVED = GEN_DELIMS + SUB_DELIMS;
const UNRESERVED = ALPHA + DIGIT + "\\-\\.\\_\\~";
const PCHAR = UNRESERVED + SUB_DELIMS + "\\:\\@";

const CharacterClasses = {
  ALPHA,
  DIGIT,
  GEN_DELIMS,
  SUB_DELIMS,
  RESERVED,
  UNRESERVED,
  RESERVED_AND_UNRESERVED: RESERVED + UNRESERVED,
  PCHAR,
  SCHEME: ALPHA + DIGIT + "\\-\\+\\.",
  HOST: UNRESERVED + SUB_DELIMS + "\\[\\:\\]",
  AUTHORITY: PCHAR + "\\[\\]",
  PATH: PCHAR + "\\/",
  QUERY: PCHAR + "\\/\\?",
  FRAGMENT: PCHAR + "\\/\\?",
};

const NormalizeCharacterClasses = {
  HOST: new RegExp(`[^${CharacterClasses.HOST}]`),
  REG_NAME: new RegExp(`[^${CharacterClasses.UNRESERVED + CharacterClasses.SUB_DELIMS}]`),
  UNRESERVED: new RegExp(`[^${CharacterClasses.UNRESERVED}]`),
  PCHAR: new RegExp(`[^${CharacterClasses.PCHAR}]`),
  SCHEME: new RegExp(`[^${CharacterClasses.SCHEME}]`),
  FRAGMENT: new RegExp(`[^${CharacterClasses.FRAGMENT}]`),
  QUERY: /[^a-zA-Z0-9\-._~!$'()*+,=:@/?%]|%(?!2B|2b)/,
};

const NormalizeByPosition = {
  PCHAR: new RegExp(`[^${CharacterClasses.PCHAR}%]`),
  QUERY_PAIR: new RegExp(`[^${CharacterClasses.QUERY.replace("\\&", "").replace("\\;", "")}%]`),
  FRAGMENT: new RegExp(`[^${CharacterClasses.FRAGMENT}%]`),
  LEAVE_IN_SEGMENT: "%",
  LEAVE_IN_QUERY_VALUE: "&;+%",
  LEAVE_IN_QUERY_NAME: "&;+=%",
  LEAVE_IN_FRAGMENT: "%",
  FIRST_SEGMENT: /^[^/]*/,
  BARE_PERCENT: /%(?![0-9A-Fa-f]{2})/g,
  TRIPLET: /%[0-9A-Fa-f]{2}/g,
  NFC_DELIMITER: /(\u037E)/u,
  SPLIT_TRIPLETS_AND_DELIMITER: /(%[0-9A-Fa-f]{2}|\u037E)/u,

  queryPair(pair: string, characterClass: RegExp): string {
    const [name, separator, value] = rbStrPartition(pair, "=");
    const normalized = URI.normalizeComponent(
      name,
      characterClass,
      NormalizeByPosition.LEAVE_IN_QUERY_NAME,
    )!;
    if (separator === "") return normalized;
    return (
      normalized +
      separator +
      URI.normalizeComponent(value, characterClass, NormalizeByPosition.LEAVE_IN_QUERY_VALUE)
    );
  },

  encodeRelativeColons(path: string, scheme: string | null): string {
    if (scheme != null || path.startsWith("/")) return path;
    return path.replace(NormalizeByPosition.FIRST_SEGMENT, (segment) =>
      segment.replaceAll(":", "%3A"),
    );
  },
};

const CharacterClassesRegexps = {
  AUTHORITY: new RegExp(`[^${CharacterClasses.AUTHORITY}]`),
  FRAGMENT: new RegExp(`[^${CharacterClasses.FRAGMENT}]`),
  HOST: new RegExp(`[^${CharacterClasses.HOST}]`),
  PATH: new RegExp(`[^${CharacterClasses.PATH}]`),
  QUERY: new RegExp(`[^${CharacterClasses.QUERY}]`),
  RESERVED: new RegExp(`[^${CharacterClasses.RESERVED}]`),
  RESERVED_AND_UNRESERVED: new RegExp(`[^${CharacterClasses.RESERVED_AND_UNRESERVED}]`),
  SCHEME: new RegExp(`[^${CharacterClasses.SCHEME}]`),
  UNRESERVED: new RegExp(`[^${CharacterClasses.UNRESERVED}]`),
};

const IP_LITERAL = /^\[.*\]$/s;
const EMPTY_STR = "";

const URIREGEX = /^(([^:/?#]+):)?(\/\/([^/?#]*))?([^?#]*)(\?([^#]*))?(#(.*))?$/m;

const PORT_MAPPING: Record<string, number> = Object.freeze({
  http: 80,
  https: 443,
  ftp: 21,
  tftp: 69,
  sftp: 22,
  ssh: 22,
  "svn+ssh": 22,
  telnet: 23,
  nntp: 119,
  gopher: 70,
  wais: 210,
  ldap: 389,
  prospero: 1525,
});

const SELF_REF = ".";
const PARENT = "..";

const LARGEST_PORT = (1n << 62n) - 1n;

const LARGEST_TRANSPORT_PORT = 65535;

const SEQUENCE_ENCODING_TABLE = Array.from({ length: 256 }, (_, byte) =>
  byte.toString(16).padStart(2, "0"),
);

const SEQUENCE_UPCASED_PERCENT_ENCODING_TABLE = Array.from(
  { length: 256 },
  (_, byte) => `%${byte.toString(16).toUpperCase().padStart(2, "0")}`,
);

const NORMPATH = /^(?!\/)[^/:]*:.*$/m;

const IPV6_PIECE = /^[0-9A-Fa-f]{1,4}$/;
const DEC_OCTET = "(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9])";
const IPV4_ADDRESS = new RegExp(`^${DEC_OCTET}(?:\\.${DEC_OCTET}){3}$`);
const IPV_FUTURE = /^[vV][0-9A-Fa-f]+\.[A-Za-z0-9\-._~!$&'()*+,;=:]+$/;

// eslint-disable-next-line no-control-regex
const REQUEST_TARGET_UNSAFE = /[\x00-\x20\x7F]/g;

const NONE = Object.freeze({});
type None = typeof NONE;

export interface URIOptions {
  scheme?: string | null;
  user?: string | null;
  password?: string | null;
  userinfo?: string | null;
  host?: string | null;
  port?: string | number | null;
  authority?: string | null;
  path?: string | null;
  query?: string | null;
  queryValues?: Record<string, QueryValue> | QueryPair[] | null;
  fragment?: string | null;
}

export class URI {
  static readonly InvalidURIError = class InvalidURIError extends StandardError {};

  static readonly CharacterClasses = CharacterClasses;
  static readonly NormalizeCharacterClasses = NormalizeCharacterClasses;
  static readonly CharacterClassesRegexps = CharacterClassesRegexps;

  static readonly SLASH = "/";
  static readonly EMPTY_STR = EMPTY_STR;
  static readonly URIREGEX = URIREGEX;
  static readonly PORT_MAPPING = PORT_MAPPING;
  static readonly SEQUENCE_ENCODING_TABLE = SEQUENCE_ENCODING_TABLE;
  static readonly SEQUENCE_UPCASED_PERCENT_ENCODING_TABLE = SEQUENCE_UPCASED_PERCENT_ENCODING_TABLE;
  static readonly NORMPATH = NORMPATH;

  static parse(uri: unknown): URI | null {
    if (uri == null || uri === false) return null;
    if (uri instanceof this) return uri.dup();

    if (/^URI\b/.test(rbObjClassname(uri))) {
      uri = String(uri);
    }

    if (typeof uri !== "string") {
      try {
        uri = (uri as { toStr(): string }).toStr();
      } catch (error) {
        if (
          error instanceof TypeError ||
          error instanceof NoMethodError ||
          error instanceof globalThis.TypeError
        ) {
          throw new TypeError(`Can't convert ${rbObjClassname(uri)} into String.`);
        }
        throw error;
      }
    }

    const fragments = (uri as string).match(URIREGEX)!;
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
      try {
        if (
          typeof component === "number" ||
          typeof component === "bigint" ||
          component === true ||
          component === false
        ) {
          component = String(component);
        } else {
          component = (component as { toStr(): string }).toStr();
        }
      } catch (error) {
        if (
          error instanceof TypeError ||
          error instanceof NoMethodError ||
          error instanceof globalThis.TypeError
        ) {
          throw new TypeError(`Can't convert ${rbObjClassname(component)} into String.`);
        }
        throw error;
      }
    }

    if (typeof characterClass !== "string" && !(characterClass instanceof RegExp)) {
      throw new TypeError(`Expected String or Regexp, got ${rbInspect(characterClass)}`);
    }
    if (typeof characterClass === "string") {
      characterClass = new RegExp(`[^${characterClass}]`);
    }
    component = Array.from(new TextEncoder().encode(component as string), (byte) =>
      String.fromCharCode(byte),
    ).join("");
    component = (component as string).replace(
      new RegExp(characterClass, characterClass.flags.replace("g", "") + "g"),
      (char) => SEQUENCE_UPCASED_PERCENT_ENCODING_TABLE[char.charCodeAt(0)],
    );
    if (upcaseEncoded.length > 0) {
      const upcaseEncodedChars = [...new TextEncoder().encode(upcaseEncoded)].map(
        (byte) => SEQUENCE_ENCODING_TABLE[byte],
      );
      component = (component as string).replace(
        new RegExp(`%(${upcaseEncodedChars.join("|")})`, "g"),
        (sequence) => sequence.toUpperCase(),
      );
    }

    return new TextDecoder().decode(
      Uint8Array.from(component as string, (char) => char.charCodeAt(0)),
    );
  }

  static escapeComponent(
    component: unknown,
    characterClass: string | RegExp = CharacterClassesRegexps.RESERVED_AND_UNRESERVED,
    upcaseEncoded = "",
  ): string | null {
    return this.encodeComponent(component, characterClass, upcaseEncoded);
  }

  static unencode(
    uri: unknown,
    returnType: typeof String | typeof URI = String,
    leaveEncoded = "",
  ): string | URI | null {
    if (uri == null) return null;

    if (typeof uri !== "string") {
      try {
        uri = (uri as { toStr(): string }).toStr();
      } catch (error) {
        if (
          error instanceof NoMethodError ||
          error instanceof TypeError ||
          error instanceof globalThis.TypeError
        ) {
          throw new TypeError(`Can't convert ${rbObjClassname(uri)} into String.`);
        }
        throw error;
      }
    }
    if (returnType !== String && returnType !== URI) {
      throw new TypeError(
        "Expected Class (String or Addressable::URI), " + `got ${rbInspect(returnType)}`,
      );
    }

    const source = new TextEncoder().encode(uri as string);
    const bytes: number[] = [];
    for (let i = 0; i < source.length; i++) {
      const sequence = String.fromCharCode(...source.subarray(i, i + 3));
      if (/^%[0-9a-f]{2}$/i.test(sequence)) {
        const c = parseInt(sequence.slice(1, 3), 16);
        if (leaveEncoded.includes(String.fromCharCode(c))) {
          bytes.push(...source.subarray(i, i + 3));
        } else {
          bytes.push(c);
        }
        i += 2;
      } else {
        bytes.push(source[i]);
      }
    }

    const result = new TextDecoder().decode(new Uint8Array(bytes));
    if (returnType === String) {
      return result;
    } else {
      return URI.parse(result);
    }
  }

  static unescape(
    uri: unknown,
    returnType: typeof String | typeof URI = String,
    leaveEncoded = "",
  ): string | URI | null {
    return this.unencode(uri, returnType, leaveEncoded);
  }

  static unencodeComponent(
    uri: unknown,
    returnType: typeof String | typeof URI = String,
    leaveEncoded = "",
  ): string | URI | null {
    return this.unencode(uri, returnType, leaveEncoded);
  }

  static unescapeComponent(
    uri: unknown,
    returnType: typeof String | typeof URI = String,
    leaveEncoded = "",
  ): string | URI | null {
    return this.unencode(uri, returnType, leaveEncoded);
  }

  /** @missingRailsArgs join — PERMANENT */
  static normalizeComponent(
    component: unknown,
    characterClass: string | RegExp = CharacterClassesRegexps.RESERVED_AND_UNRESERVED,
    leaveEncoded = "",
  ): string | null {
    if (component == null) return null;

    if (typeof component !== "string") {
      try {
        component = (component as { toStr(): string }).toStr();
      } catch (error) {
        if (
          error instanceof NoMethodError ||
          error instanceof TypeError ||
          error instanceof globalThis.TypeError
        ) {
          throw new TypeError(`Can't convert ${rbObjClassname(component)} into String.`);
        }
        throw error;
      }
    }

    if (typeof characterClass !== "string" && !(characterClass instanceof RegExp)) {
      throw new TypeError(`Expected String or Regexp, got ${rbInspect(characterClass)}`);
    }
    if (typeof characterClass === "string") {
      if (leaveEncoded.length > 0) {
        if (!leaveEncoded.includes("%")) leaveEncoded += "%";
        if (!characterClass.includes("%")) characterClass += "%";
      }
      characterClass = new RegExp(`[^${characterClass}]`);
    }
    const keepPercent = leaveEncoded.includes("%");
    if (keepPercent) {
      component = (component as string).replace(NormalizeByPosition.BARE_PERCENT, "%25");
    }
    const upcaseEncoded = keepPercent ? "" : leaveEncoded;
    const unencoded = this.unencodeComponent(component, String, leaveEncoded) as string;
    let encoded: string;
    try {
      const split = keepPercent
        ? NormalizeByPosition.SPLIT_TRIPLETS_AND_DELIMITER
        : NormalizeByPosition.NFC_DELIMITER;
      const normalized = unencoded
        .split(split)
        .map((part, index) =>
          index % 2 === 1 ? part : UnicodeNormalization.normalize(part, "nfc"),
        )
        .join("");
      encoded = this.encodeComponent(normalized, characterClass, upcaseEncoded)!;
    } catch (error) {
      if (!(error instanceof ArgumentError)) throw error;
      encoded = this.encodeComponent(unencoded, characterClass, upcaseEncoded)!;
    }
    if (keepPercent) {
      encoded = encoded.replace(NormalizeByPosition.TRIPLET, (triplet) => triplet.toUpperCase());
    }
    return encoded;
  }

  private _site: string | null = null;
  private _normalizedSite: string | null = null;
  private _scheme: string | null = null;
  private _user: string | null = null;
  private _normalizedScheme: string | None | null = NONE;
  private _normalizedUser: string | None | null = NONE;
  private _uriString: string | null = null;
  private _hash: number | null = null;
  private _userinfo: string | null = null;
  private _normalizedUserinfo: string | None | null = NONE;
  private _authority: string | null = null;
  private _password: string | null = null;
  private _normalizedAuthority: string | null = null;
  private _port: number | null = null;
  private _normalizedPassword: string | None | null = NONE;
  private _host: string | null = null;
  private _normalizedHost: string | null = null;
  private _normalizedPort: number | None | null = NONE;
  private _path: string = EMPTY_STR;
  private _normalizedPath: string | null = null;
  private _normalizedQuery: string | None | null = NONE;
  private _fragment: string | null = null;
  private _normalizedFragment: string | None | null = NONE;
  private _query: string | null = null;
  private _validationDeferred?: boolean;

  constructor(options: URIOptions = {}) {
    if ("authority" in options) {
      if (["userinfo", "user", "password", "host", "port"].some((key) => key in options)) {
        throw new ArgumentError(
          "Cannot specify both an authority and any of the components " + "within the authority.",
        );
      }
    }
    if ("userinfo" in options) {
      if (["user", "password"].some((key) => key in options)) {
        throw new ArgumentError("Cannot specify both a userinfo and either the user or password.");
      }
    }

    this.resetIvs();

    this.deferValidation(() => {
      if (options.scheme != null) this.scheme = options.scheme;
      if (options.user != null) this.user = options.user;
      if (options.password != null) this.password = options.password;
      if (options.userinfo != null) this.userinfo = options.userinfo;
      if (options.host != null) this.host = options.host;
      if (options.port != null) this.port = options.port;
      if (options.authority != null) this.authority = options.authority;
      if (options.path != null) this.path = options.path;
      if (options.query != null) this.query = options.query;
      if (options.queryValues != null) {
        this.setQueryValues(options.queryValues);
      }
      if (options.fragment != null) this.fragment = options.fragment;
    });

    this.toString();
  }

  freeze(): this {
    this.prepareToFreeze();
    return Object.freeze(this);
  }

  get scheme(): string | null {
    return this._scheme;
  }

  normalizedScheme(): string | null {
    if (this.scheme == null) return null;
    if (this._normalizedScheme === NONE) {
      this._normalizedScheme = /^\s*ssh\+svn\s*$/im.test(this.scheme)
        ? "svn+ssh"
        : URI.normalizeComponent(
            this.scheme.trim().toLowerCase(),
            URI.NormalizeCharacterClasses.SCHEME,
          );
    }
    return this._normalizedScheme as string | null;
  }

  set scheme(newScheme: string | null) {
    if (newScheme != null && !rbObjRespondTo(newScheme, "toStr")) {
      throw new TypeError(`Can't convert ${rbObjClassname(newScheme)} into String.`);
    } else if (newScheme != null) {
      newScheme =
        typeof newScheme === "string" ? newScheme : (newScheme as { toStr(): string }).toStr();
    }
    if (newScheme != null && !/^[a-z][a-z0-9.+-]*$/i.test(newScheme)) {
      throw new URI.InvalidURIError(`Invalid scheme format: '${newScheme}'`);
    }
    this._scheme = newScheme;
    if ((this._scheme ?? "").trim() === "") this._scheme = null;

    this._normalizedScheme = NONE;
    this._normalizedUser = NONE;
    this._normalizedPassword = NONE;
    this._normalizedUserinfo = NONE;
    this._normalizedPort = NONE;
    this._normalizedPath = null;
    this.removeCompositeValues();

    this.validate();
  }

  get user(): string | null {
    return this._user;
  }

  normalizedUser(): string | null {
    if (this.user == null) return null;
    if (this._normalizedUser !== NONE) return this._normalizedUser as string | null;
    if (
      /https?/.test(this.normalizedScheme() ?? "") &&
      this.user.trim() === "" &&
      (this.password == null || this.password.trim() === "")
    ) {
      this._normalizedUser = null;
    } else {
      this._normalizedUser = URI.normalizeComponent(
        this.user.trim(),
        URI.NormalizeCharacterClasses.UNRESERVED,
      );
    }
    return this._normalizedUser as string | null;
  }

  set user(newUser: string | null) {
    if (newUser != null && !rbObjRespondTo(newUser, "toStr")) {
      throw new TypeError(`Can't convert ${rbObjClassname(newUser)} into String.`);
    }
    this._user =
      newUser != null
        ? typeof newUser === "string"
          ? newUser
          : (newUser as { toStr(): string }).toStr()
        : null;

    if (this.password != null) {
      if (this.user == null) this._user = EMPTY_STR;
    }

    this._userinfo = null;
    this._normalizedUserinfo = NONE;
    this._authority = null;
    this._normalizedUser = NONE;
    this._normalizedPassword = NONE;
    this.removeCompositeValues();

    this.validate();
  }

  get password(): string | null {
    return this._password;
  }

  normalizedPassword(): string | null {
    if (this.password == null) return null;
    if (this._normalizedPassword !== NONE) return this._normalizedPassword as string | null;
    if (
      /https?/.test(this.normalizedScheme() ?? "") &&
      this.password.trim() === "" &&
      (this.user == null || this.user.trim() === "")
    ) {
      this._normalizedPassword = null;
    } else {
      this._normalizedPassword = URI.normalizeComponent(
        this.password.trim(),
        URI.NormalizeCharacterClasses.UNRESERVED,
      );
    }
    return this._normalizedPassword as string | null;
  }

  set password(newPassword: string | null) {
    if (newPassword != null && !rbObjRespondTo(newPassword, "toStr")) {
      throw new TypeError(`Can't convert ${rbObjClassname(newPassword)} into String.`);
    }
    this._password =
      newPassword != null
        ? typeof newPassword === "string"
          ? newPassword
          : (newPassword as { toStr(): string }).toStr()
        : null;

    if (this._password != null) {
      if (this.user == null) this.user = EMPTY_STR;
    }

    this._userinfo = null;
    this._normalizedUserinfo = NONE;
    this._authority = null;
    this._normalizedPassword = NONE;
    this._normalizedUser = NONE;
    this.removeCompositeValues();

    this.validate();
  }

  get userinfo(): string | null {
    const currentUser = this.user;
    const currentPassword = this.password;
    if (currentUser == null && currentPassword == null) return null;
    if (this._userinfo == null) {
      if (currentUser != null && currentPassword != null) {
        this._userinfo = `${currentUser}:${currentPassword}`;
      } else if (currentUser != null && currentPassword == null) {
        this._userinfo = currentUser;
      }
    }
    return this._userinfo;
  }

  normalizedUserinfo(): string | null {
    if (this.userinfo == null) return null;
    if (this._normalizedUserinfo !== NONE) return this._normalizedUserinfo as string | null;
    const currentUser = this.normalizedUser();
    const currentPassword = this.normalizedPassword();
    if (currentUser == null && currentPassword == null) {
      this._normalizedUserinfo = null;
    } else if (currentUser != null && currentPassword != null) {
      this._normalizedUserinfo = `${currentUser}:${currentPassword}`;
    } else if (currentUser != null && currentPassword == null) {
      this._normalizedUserinfo = currentUser;
    } else {
      this._normalizedUserinfo = null;
    }
    return this._normalizedUserinfo as string | null;
  }

  set userinfo(newUserinfo: string | null) {
    if (newUserinfo != null && !rbObjRespondTo(newUserinfo, "toStr")) {
      throw new TypeError(`Can't convert ${rbObjClassname(newUserinfo)} into String.`);
    }
    let newUser: string | null;
    let newPassword: string | null;
    if (newUserinfo != null) {
      newUser =
        (typeof newUserinfo === "string"
          ? newUserinfo
          : (newUserinfo as { toStr(): string }).toStr()
        )
          .trim()
          .match(/^([^:]*):?/m)?.[1] ?? null;
      newPassword =
        (typeof newUserinfo === "string"
          ? newUserinfo
          : (newUserinfo as { toStr(): string }).toStr()
        )
          .trim()
          .match(/:(.*)$/m)?.[1] ?? null;
    } else {
      newUser = null;
      newPassword = null;
    }

    this.password = newPassword;
    this.user = newUser;

    this._authority = null;
    this.removeCompositeValues();

    this.validate();
  }

  get host(): string | null {
    return this._host;
  }

  normalizedHost(): string | null {
    if (this.host == null) return null;

    if (this._normalizedHost == null) {
      if (this.host.trim() !== "") {
        const host = downcase(this.host.trim(), []);
        const unencoded = URI.unencodeComponent(host) as string;
        let result: string;
        if (!unencoded.includes("\uFFFD")) {
          try {
            result = IDNA.toAscii(downcase(unencoded, [])).replaceAll("%", "%25");
          } catch (error) {
            if (!IDNA.CONVERSION_ERRORS.some((klass) => error instanceof klass)) throw error;
            result = this.host.trim().replace(/[A-Z]/g, (letter) => letter.toLowerCase());
          }
        } else {
          result = host;
        }
        if (/[^.]\.$/.test(result)) {
          result = result.slice(0, -1);
        }
        this._normalizedHost = URI.normalizeComponent(
          result,
          IP_LITERAL.test(this.host)
            ? NormalizeCharacterClasses.HOST
            : NormalizeCharacterClasses.REG_NAME,
        );
      } else {
        this._normalizedHost = EMPTY_STR;
      }
    }
    return this._normalizedHost;
  }

  set host(newHost: string | null) {
    if (newHost != null && !rbObjRespondTo(newHost, "toStr")) {
      throw new TypeError(`Can't convert ${rbObjClassname(newHost)} into String.`);
    }
    this._host =
      newHost != null
        ? typeof newHost === "string"
          ? newHost
          : (newHost as { toStr(): string }).toStr()
        : null;

    this._authority = null;
    this._normalizedHost = null;
    this.removeCompositeValues();

    this.validate();
  }

  get authority(): string | null {
    if (this.host == null) return null;
    if (this._authority == null) {
      let authority = "";
      if (this.userinfo != null) {
        authority += `${this.userinfo}@`;
      }
      authority += this.host;
      if (this.port != null) {
        authority += `:${this.port}`;
      }
      this._authority = authority;
    }
    return this._authority;
  }

  normalizedAuthority(): string | null {
    if (this.authority == null) return null;
    if (this._normalizedAuthority == null) {
      let authority = "";
      if (this.normalizedUserinfo() != null) {
        authority += `${this.normalizedUserinfo()}@`;
      }
      authority += this.normalizedHost();
      if (this.normalizedPort() != null) {
        authority += `:${this.normalizedPort()}`;
      }
      this._normalizedAuthority = authority;
    }
    return this._normalizedAuthority;
  }

  set authority(newAuthority: string | null) {
    let newUser: string | null = null;
    let newPassword: string | null = null;
    let newHost: string | null = null;
    let newPort: string | null = null;
    if (newAuthority != null) {
      if (!rbObjRespondTo(newAuthority, "toStr")) {
        throw new TypeError(`Can't convert ${rbObjClassname(newAuthority)} into String.`);
      }
      newAuthority =
        typeof newAuthority === "string"
          ? newAuthority
          : (newAuthority as { toStr(): string }).toStr();
      const newUserinfo = newAuthority.match(/^([^[\]]*)@/m)?.[1] ?? null;
      if (newUserinfo != null) {
        newUser = newUserinfo.trim().match(/^([^:]*):?/m)?.[1] ?? null;
        newPassword = newUserinfo.trim().match(/:(.*)$/m)?.[1] ?? null;
      }
      newHost = newAuthority
        .replace(/^([^[\]]*)@/m, EMPTY_STR)
        .replace(/:([^:@[\]]*?)$/m, EMPTY_STR);
      newPort = newAuthority.match(/:([^:@[\]]*?)$/m)?.[1] ?? null;
    }

    this.password = newPassword;
    this.user = newUser;
    this.host = newHost;
    this.port = newPort;

    this._userinfo = null;
    this._normalizedUserinfo = NONE;
    this.removeCompositeValues();

    this.validate();
  }

  get origin(): string {
    if (this.scheme != null && this.authority != null) {
      if (this.normalizedPort() != null) {
        return (
          `${this.normalizedScheme()}://${this.normalizedHost()}` + `:${this.normalizedPort()}`
        );
      } else {
        return `${this.normalizedScheme()}://${this.normalizedHost()}`;
      }
    } else {
      return "null";
    }
  }

  set origin(newOrigin: string | null) {
    let newScheme: string | null = null;
    let newHost: string | null = null;
    let newPort: string | null = null;
    if (newOrigin != null) {
      if (!rbObjRespondTo(newOrigin, "toStr")) {
        throw new TypeError(`Can't convert ${rbObjClassname(newOrigin)} into String.`);
      }
      newOrigin =
        typeof newOrigin === "string" ? newOrigin : (newOrigin as { toStr(): string }).toStr();
      const originMatch = newOrigin.match(/^([^:/?#]+):\/\/(\[[^\]]+\]|[^/?#:@]+)(?::([^/?#]*))?$/);
      if (!/^[^:/?#]+:\/\//.test(newOrigin)) {
        throw new URI.InvalidURIError("An origin cannot omit the scheme.");
      }
      if (originMatch) {
        [newScheme, newHost, newPort] = [originMatch[1], originMatch[2], originMatch[3] ?? null];
      }
      if (originMatch == null || (newPort ?? "").includes("@")) {
        if (/^[^:/?#]+:\/\/$/.test(newOrigin)) {
          throw new URI.InvalidURIError("An origin cannot omit the host.");
        }
        throw new URI.InvalidURIError(
          "An origin cannot include userinfo, a path, query, or fragment.",
        );
      }
      if (newPort != null && !/^\d*$/.test(newPort)) {
        throw new URI.InvalidURIError(`Invalid port number: ${rbInspect(newPort)}`);
      }
      if (newPort === EMPTY_STR) newPort = null;
    }

    this.scheme = newScheme;
    this.host = newHost;
    this.port = newPort;
    this.userinfo = null;

    this._userinfo = null;
    this._normalizedUserinfo = NONE;
    this._authority = null;
    this._normalizedAuthority = null;
    this.removeCompositeValues();

    this.validate();
  }

  static ipBasedSchemes(): string[] {
    return Object.keys(this.portMapping());
  }

  static portMapping(): Record<string, number> {
    return PORT_MAPPING;
  }

  get port(): number | null {
    return this._port;
  }

  normalizedPort(): number | null {
    if (this.port == null) return null;
    if (this._normalizedPort !== NONE) return this._normalizedPort as number | null;
    if (URI.portMapping()[this.normalizedScheme() ?? ""] === this.port) {
      this._normalizedPort = null;
    } else {
      this._normalizedPort = this.port;
    }
    return this._normalizedPort as number | null;
  }

  set port(newPort: string | number | null) {
    if (newPort != null && rbObjRespondTo(newPort, "toStr")) {
      newPort = URI.unencodeComponent(
        typeof newPort === "string" ? newPort : (newPort as unknown as { toStr(): string }).toStr(),
      ) as string;
    }

    if (typeof newPort === "string" && newPort.includes("\uFFFD")) {
      throw new URI.InvalidURIError("Invalid encoding in port");
    }

    if (Number.isInteger(newPort) && (newPort as number) > LARGEST_PORT) {
      throw new URI.InvalidURIError("Port number too large");
    }

    if (newPort != null && !/^\d+$/.test(String(newPort))) {
      throw new URI.InvalidURIError(`Invalid port number: ${rbInspect(newPort)}`);
    }

    const digits = String(newPort ?? "").replace(/^0+/, EMPTY_STR);
    const largest = String(LARGEST_PORT);
    if (digits.length > largest.length || (digits.length === largest.length && digits > largest)) {
      throw new URI.InvalidURIError("Port number too large");
    }

    this._port = digits === "" ? 0 : Number(digits);
    if (this._port === 0) this._port = null;

    this._authority = null;
    this._normalizedPort = NONE;
    this.removeCompositeValues();

    this.validate();
  }

  defaultPort(): number | null {
    return this.scheme != null
      ? (URI.portMapping()[this.scheme.trim().toLowerCase()] ?? null)
      : null;
  }

  get site(): string | null {
    if (this.scheme == null && this.authority == null) return null;
    if (this._site == null) {
      let siteString = "";
      if (this.scheme != null) siteString += `${this.scheme}:`;
      if (this.authority != null) siteString += `//${this.authority}`;
      this._site = siteString;
    }
    return this._site;
  }

  normalizedSite(): string | null {
    if (this.site == null) return null;
    if (this._normalizedSite == null) {
      let siteString = "";
      if (this.normalizedScheme() != null) siteString += `${this.normalizedScheme()}:`;
      if (this.normalizedAuthority() != null) siteString += `//${this.normalizedAuthority()}`;
      this._normalizedSite = siteString;
    }
    return this._normalizedSite;
  }

  set site(newSite: string | null) {
    if (newSite == null) {
      this.scheme = null;
      this.authority = null;
    } else {
      if (!rbObjRespondTo(newSite, "toStr")) {
        throw new TypeError(`Can't convert ${rbObjClassname(newSite)} into String.`);
      }
      newSite = typeof newSite === "string" ? newSite : (newSite as { toStr(): string }).toStr();
      this.scheme = newSite.match(/^(?:([^:/?#]+):)?(?:\/\/(?:[^/?#]*))?$/m)?.[1] ?? null;
      this.authority = newSite.match(/^(?:(?:[^:/?#]+):)?(?:\/\/([^/?#]*))?$/m)?.[1] ?? null;
    }
  }

  get path(): string {
    return this._path;
  }

  normalizedPath(): string {
    if (this._normalizedPath == null) {
      const path = this.path;
      let result = path
        .trim()
        .split(URI.SLASH)
        .map((segment) =>
          URI.normalizeComponent(
            segment,
            NormalizeByPosition.PCHAR,
            NormalizeByPosition.LEAVE_IN_SEGMENT,
          ),
        )
        .join(URI.SLASH);

      result = NormalizeByPosition.encodeRelativeColons(URI.normalizePath(result)!, this.scheme);
      if (
        result === "" &&
        ["http", "https", "ftp", "tftp"].includes(this.normalizedScheme() ?? "")
      ) {
        result = URI.SLASH;
      }
      this._normalizedPath = result;
    }
    return this._normalizedPath;
  }

  set path(newPath: string | null) {
    if (newPath != null && !rbObjRespondTo(newPath, "toStr")) {
      throw new TypeError(`Can't convert ${rbObjClassname(newPath)} into String.`);
    }
    this._path =
      newPath == null
        ? EMPTY_STR
        : typeof newPath === "string"
          ? newPath
          : (newPath as { toStr(): string }).toStr();
    if (this._path !== "" && this._path.slice(0, 1) !== URI.SLASH && this.host != null) {
      this._path = `/${this._path}`;
    }

    this._normalizedPath = null;
    this.removeCompositeValues();

    this.validate();
  }

  get query(): string | null {
    return this._query;
  }

  normalizedQuery(...flags: ("compacted" | "sorted")[]): string | null {
    if (this.query == null) return null;
    if (flags.length === 0 && this._normalizedQuery !== NONE) {
      return this._normalizedQuery as string | null;
    }
    let pairs = this.query.split("&");
    if (flags.includes("compacted")) pairs = uniq(pairs.filter((pair) => pair !== ""));
    if (flags.includes("sorted")) pairs.sort();
    const component = pairs
      .map((pair) => NormalizeByPosition.queryPair(pair, NormalizeByPosition.QUERY_PAIR))
      .join("&");
    const normalizedQuery = component === "" ? null : component;
    if (flags.length === 0) this._normalizedQuery = normalizedQuery;
    return normalizedQuery;
  }

  set query(newQuery: string | null) {
    if (newQuery != null && !rbObjRespondTo(newQuery, "toStr")) {
      throw new TypeError(`Can't convert ${rbObjClassname(newQuery)} into String.`);
    }
    this._query =
      newQuery != null
        ? typeof newQuery === "string"
          ? newQuery
          : (newQuery as { toStr(): string }).toStr()
        : null;

    this._normalizedQuery = NONE;
    this.removeCompositeValues();
  }

  queryValues(returnType: ArrayConstructor): QueryPair[] | null;
  queryValues(returnType?: ObjectConstructor): Record<string, string | null> | null;
  queryValues(
    returnType: ObjectConstructor | ArrayConstructor = Object,
  ): Record<string, string | null> | QueryPair[] | null {
    const emptyAccumulator: Record<string, string | null> | QueryPair[] =
      Array === returnType ? [] : {};
    if (returnType !== Object && returnType !== Array) {
      throw new ArgumentError("Invalid return type. Must be Hash or Array.");
    }
    if (this.query == null) return null;
    const queryScheme = this.normalizedScheme();
    const formEncoded = queryScheme == null || queryScheme === "http" || queryScheme === "https";
    const splitQuery = this.query
      .split("&")
      .map((pair): [string, (string | null)?] | null => {
        if (pair === "") return null;
        const index = pair.indexOf("=");
        return index === -1 ? [pair] : [pair.slice(0, index), pair.slice(index + 1)];
      })
      .filter((pair) => pair != null);
    return splitQuery.reduce(
      (accu, pair) => {
        let key = pair[0];
        if (formEncoded) key = key.replaceAll("+", " ");
        pair[0] = URI.unencodeComponent(key) as string;
        if (typeof pair[1] === "string") {
          let value = pair[1];
          if (formEncoded) value = value.replaceAll("+", " ");
          pair[1] = URI.unencodeComponent(value) as string;
        }
        if (returnType === Object) {
          (accu as Record<string, string | null>)[pair[0]] = pair[1] ?? null;
        } else {
          (accu as QueryPair[]).push(pair);
        }
        return accu;
      },
      Array.isArray(emptyAccumulator) ? [...emptyAccumulator] : { ...emptyAccumulator },
    );
  }

  setQueryValues(newQueryValues: Record<string, QueryValue> | QueryPair[] | null): null | void {
    if (newQueryValues == null) {
      this.query = null;
      return null;
    }

    if (!Array.isArray(newQueryValues)) {
      if (!rbObjRespondTo(newQueryValues, "toHash")) {
        throw new TypeError(`Can't convert ${rbObjClassname(newQueryValues)} into Hash.`);
      }
      newQueryValues = Object.entries(newQueryValues).map(
        ([key, value]): QueryPair => [key, value],
      );
      newQueryValues.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    }

    let buffer = "";
    for (const [key, value] of newQueryValues) {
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

  /**
   * @missingRailsCall b — PERMANENT
   * @missingRailsCall force_encoding — PERMANENT
   */
  get requestUri(): string | null {
    if (this.isAbsolute() && !/^https?$/im.test(this.scheme!)) return null;
    const target =
      (this.path !== "" ? this.path : URI.SLASH) +
      (this.query != null ? `?${this.query}` : EMPTY_STR);
    if (target.search(REQUEST_TARGET_UNSAFE) === -1) return target;
    return target.replace(REQUEST_TARGET_UNSAFE, (character) =>
      sprintf("%%%02X", character.charCodeAt(0)),
    );
  }

  set requestUri(newRequestUri: string) {
    if (!rbObjRespondTo(newRequestUri, "toStr")) {
      throw new TypeError(`Can't convert ${rbObjClassname(newRequestUri)} into String.`);
    }
    if (this.isAbsolute() && !/^https?$/im.test(this.scheme!)) {
      throw new URI.InvalidURIError("Cannot set an HTTP request URI for a non-HTTP URI.");
    }
    newRequestUri =
      typeof newRequestUri === "string"
        ? newRequestUri
        : (newRequestUri as { toStr(): string }).toStr();
    let pathComponent = newRequestUri.match(/^([^?]*)\??(?:.*)$/m)?.[1] ?? null;
    const queryComponent = newRequestUri.match(/^(?:[^?]*)\?(.*)$/m)?.[1] ?? null;
    pathComponent = pathComponent ?? "";
    pathComponent = pathComponent !== "" ? pathComponent : URI.SLASH;
    this.path = pathComponent;
    this.query = queryComponent;

    this.removeCompositeValues();
  }

  get fragment(): string | null {
    return this._fragment;
  }

  normalizedFragment(): string | null {
    if (this.fragment == null) return null;
    if (this._normalizedFragment !== NONE) return this._normalizedFragment as string | null;
    const component = URI.normalizeComponent(
      this.fragment,
      NormalizeByPosition.FRAGMENT,
      NormalizeByPosition.LEAVE_IN_FRAGMENT,
    );
    this._normalizedFragment = component === "" ? null : component;
    return this._normalizedFragment as string | null;
  }

  set fragment(newFragment: string | null) {
    if (newFragment != null && !rbObjRespondTo(newFragment, "toStr")) {
      throw new TypeError(`Can't convert ${rbObjClassname(newFragment)} into String.`);
    }
    this._fragment =
      newFragment != null
        ? typeof newFragment === "string"
          ? newFragment
          : (newFragment as { toStr(): string }).toStr()
        : null;

    this._normalizedFragment = NONE;
    this.removeCompositeValues();

    this.validate();
  }

  isIpBased(): boolean {
    if (this.scheme != null) {
      return URI.ipBasedSchemes().includes(this.scheme.trim().toLowerCase());
    }
    return false;
  }

  isRelative(): boolean {
    return this.scheme == null;
  }

  isAbsolute(): boolean {
    return !this.isRelative();
  }

  normalize(): URI {
    if (this.normalizedScheme() === "feed") {
      if (/^feed:\/*http:\/*/m.test(this.toString())) {
        return URI.parse(this.toString().match(/^feed:\/*(http:\/*.*)/m)![1])!.normalize();
      }
    }

    return new (this.constructor as typeof URI)({
      scheme: this.normalizedScheme(),
      authority: this.normalizedAuthority(),
      path: this.normalizedPath(),
      query: this.normalizedQuery(),
      fragment: this.normalizedFragment(),
    });
  }

  normalizeBang(): this {
    return this.replaceSelf(this.normalize());
  }

  caseEquals(uri: unknown): boolean {
    let uriString: string;
    if (typeof uri !== "string" && rbObjRespondTo(uri, "normalize")) {
      uriString = (uri as URI).normalize().toString();
    } else {
      try {
        uriString = URI.parse(uri)!.normalize().toString();
      } catch (error) {
        if (error instanceof URI.InvalidURIError || error instanceof TypeError) return false;
        throw error;
      }
    }
    return this.normalize().toString() === uriString;
  }

  equals(uri: unknown): boolean {
    if (!(uri instanceof URI)) return false;
    return this.normalize().toString() === uri.normalize().toString();
  }

  eql(uri: unknown): boolean {
    if (!(uri instanceof URI)) return false;
    return this.toString() === uri.toString();
  }

  hash(): number {
    return (this._hash ??= rbHash(this.toString()) * -1);
  }

  dup(): URI {
    const duplicatedUri = new (this.constructor as typeof URI)({
      scheme: this.scheme != null ? this.scheme : null,
      user: this.user != null ? this.user : null,
      password: this.password != null ? this.password : null,
      host: this.host != null ? this.host : null,
      port: this.port,
      path: this.path != null ? this.path : null,
      query: this.query != null ? this.query : null,
      fragment: this.fragment != null ? this.fragment : null,
    });
    return duplicatedUri;
  }

  isEmpty(): boolean {
    return this.toString() === "";
  }

  toString(): string {
    if (this.scheme == null && this.path != null && this.path !== "" && NORMPATH.test(this.path)) {
      throw new URI.InvalidURIError(
        `Cannot assemble URI string with ambiguous path: '${this.path}'`,
      );
    }
    if (this._uriString == null) {
      let uriString = "";
      if (this.scheme != null) uriString += `${this.scheme}:`;
      if (this.authority != null) uriString += `//${this.authority}`;
      uriString += String(this.path);
      if (this.query != null) uriString += `?${this.query}`;
      if (this.fragment != null) uriString += `#${this.fragment}`;
      this._uriString = uriString;
    }
    return this._uriString;
  }

  toStr(): string {
    return this.toString();
  }

  toHash(): Record<string, unknown> {
    return {
      scheme: this.scheme,
      user: this.user,
      password: this.password,
      host: this.host,
      port: this.port,
      path: this.path,
      query: this.query,
      fragment: this.fragment,
    };
  }

  inspect(): string {
    return sprintf(
      "#<%s:%#0x URI:%s>",
      rbModToS(this.constructor as typeof URI),
      rbObjId(this),
      this.toString(),
    );
  }

  deferValidation(block?: () => void): void {
    const validationWasDeferred = !!this._validationDeferred;
    let saved: Components | undefined;
    try {
      if (typeof block !== "function") throw new LocalJumpError("No block given.");
      if (!(validationWasDeferred || Object.isFrozen(this))) saved = this.saveComponents();
      this._validationDeferred = true;
      block();
      this._validationDeferred = validationWasDeferred;
      if (!validationWasDeferred) this.validate();
    } catch (error) {
      if (saved) this.restoreComponents(saved);
      throw error;
    } finally {
      this._validationDeferred = validationWasDeferred;
    }
  }

  encodeWith(coder: Coder): null {
    for (const ivar of rbObjInstanceVariables(this)) {
      const value = rbObjIvarGet(this, ivar);
      if (value !== NONE) {
        const key = ivar.slice(1);
        coder[key] = value;
      }
    }
    return null;
  }

  initWith(coder: Coder): null {
    this.resetIvs();
    for (const [key, value] of Object.entries(coder)) {
      rbObjIvarSet(this, `@${key}`, value);
    }
    return null;
  }

  /** @internal */
  static normalizePath(path: string | null): string | null {
    if (path == null) return null;
    const segments = path.split(URI.SLASH);
    if (path === "") return path;

    const output = [segments[0]];
    const last = segments.length - 1;
    for (let index = 1; index <= last; index++) {
      const segment = segments[index];
      if (segment === SELF_REF) {
        if (index === last) output.push(EMPTY_STR);
      } else if (segment === PARENT) {
        if (output.length > 1) {
          output.pop();
          if (index === last) output.push(EMPTY_STR);
        } else {
          output.push(PARENT);
        }
      } else {
        output.push(segment);
      }
    }
    const normalizedPath = output.join(URI.SLASH);

    let start = 0;
    if (normalizedPath.startsWith(URI.SLASH)) {
      if (normalizedPath === `/${PARENT}`) {
        return normalizedPath.slice(0, 1);
      } else if (normalizedPath.startsWith(`/${PARENT}/`)) {
        start = PARENT.length + 1;
      }
    } else {
      while (normalizedPath[start] === SELF_REF) {
        start += 1;
        if (normalizedPath[start] === SELF_REF) start += 1;
        if (normalizedPath[start] === URI.SLASH) start += 1;
      }
    }
    return start === 0 ? normalizedPath : normalizedPath.slice(start);
  }

  validate(): null | undefined {
    if (this._validationDeferred) return;
    if (
      this.scheme != null &&
      this.isIpBased() &&
      (this.host == null || this.host === "") &&
      (this.path == null || this.path === "")
    ) {
      throw new URI.InvalidURIError(
        `Absolute URI missing hierarchical segment: '${this.toString()}'`,
      );
    }
    if (
      this.port != null &&
      this.port > LARGEST_TRANSPORT_PORT &&
      Object.hasOwn(URI.portMapping(), this.normalizedScheme() ?? "")
    ) {
      throw new URI.InvalidURIError(
        `Port number out of range for ${this.normalizedScheme()}: ` + `${this.port}`,
      );
    }
    if (this.host == null) {
      if (this.port != null || this.user != null || this.password != null) {
        throw new URI.InvalidURIError(`Hostname not supplied: '${this.toString()}'`);
      }
    }
    if (
      this.path != null &&
      this.path !== "" &&
      this.path.slice(0, 1) !== URI.SLASH &&
      this.authority != null
    ) {
      throw new URI.InvalidURIError(
        `Cannot have a relative path with an authority set: '${this.toString()}'`,
      );
    }
    if (
      this.path != null &&
      this.path !== "" &&
      this.path.slice(0, 2) === URI.SLASH + URI.SLASH &&
      this.authority == null
    ) {
      throw new URI.InvalidURIError(
        "Cannot have a path with two leading slashes " +
          `without an authority set: '${this.toString()}'`,
      );
    }
    if (this.host != null && /[<>{}/\\?#@"\s]/.test(this.host)) {
      throw new URI.InvalidURIError(`Invalid character in host: '${String(this.host)}'`);
    }
    if (this.host != null && /[[\]]/.test(this.host) && !this.isIpLiteral(this.host)) {
      throw new URI.InvalidURIError(
        "Brackets in a host must enclose an IPv6 address or an IPvFuture " +
          `literal: '${String(this.host)}'`,
      );
    }
    if (this.host != null && this.host.includes(":") && this.host[0] !== "[") {
      throw new URI.InvalidURIError(
        "A colon in a host must be inside the brackets of an IP literal: " +
          `'${String(this.host)}'`,
      );
    }
    if (this.user != null && /[/?#[\]\\:]/.test(this.user)) {
      throw new URI.InvalidURIError(`Invalid character in user: '${this.user}'`);
    }
    if (this.password != null && /[/?#[\]\\]/.test(this.password)) {
      throw new URI.InvalidURIError("Invalid character in password");
    }
    return null;
  }

  isIpLiteral(host: string): boolean {
    const inner = host.match(/^\[([^[\]]*)\]$/)?.[1] ?? null;
    if (inner == null) return false;
    return IPV_FUTURE.test(inner) ? true : this.isIpv6Address(inner);
  }

  isIpv6Address(address: string): boolean {
    let halves: (string | string[])[] = address.split("::");
    if (halves.length === 0 || halves.length > 2) return false;
    halves = halves.map((half) => ((half as string) === "" ? [] : (half as string).split(":")));
    let groups = 0;
    const last = halves.at(-1) as string[];
    if (last.at(-1) != null && last.at(-1)!.includes(".")) {
      if (!IPV4_ADDRESS.test(last.at(-1)!)) return false;
      halves[halves.length - 1] = last.slice(0, -1);
      groups = 2;
    }
    const pieces = halves.flat();
    if (!pieces.every((piece) => IPV6_PIECE.test(piece))) return false;
    groups += pieces.length;
    return halves.length === 2 ? groups <= 7 : groups === 8;
  }

  replaceSelf(uri: URI): this {
    this.resetIvs();

    this._scheme = uri.scheme;
    this._user = uri.user;
    this._password = uri.password;
    this._host = uri.host;
    this._port = uri.port;
    this._path = uri.path;
    this._query = uri.query;
    this._fragment = uri.fragment;
    return this;
  }

  removeCompositeValues(): void {
    this._uriString = null;
    this._hash = null;
    this._site = null;
    this._normalizedSite = null;
    this._normalizedAuthority = null;
  }

  /** @internal */
  private initializeCopy(_other: URI): void {
    for (const ivar of rbObjInstanceVariables(this)) {
      const value = rbObjIvarGet(this, ivar);
      if (typeof value === "string") rbObjIvarSet(this, ivar, rbObjDup(value));
    }
  }

  /** @internal */
  private prepareToFreeze(): void {
    this.normalizedScheme();
    this.normalizedUser();
    this.normalizedPassword();
    this.normalizedUserinfo();
    this.normalizedHost();
    this.normalizedPort();
    this.normalizedAuthority();
    this.normalizedSite();
    this.normalizedPath();
    this.normalizedQuery();
    this.normalizedFragment();
    this.hash();
  }

  /** @internal */
  private isComponentsRestoredElsewhere(): boolean {
    return Object.isFrozen(this) || !!this._validationDeferred;
  }

  /** @internal */
  private saveComponents(): Components {
    return [
      this._scheme,
      this._user,
      this._password,
      this._host,
      this._port,
      this._path,
      this._query,
      this._fragment,
    ];
  }

  /** @internal */
  private restoreComponents(saved: Components): void {
    this.resetIvs();
    [
      this._scheme,
      this._user,
      this._password,
      this._host,
      this._port,
      this._path,
      this._query,
      this._fragment,
    ] = saved;
  }

  /** @internal */
  private resetIvs(): void {
    if (Object.isFrozen(this)) {
      throw new FrozenError(`can't modify frozen ${rbObjClassname(this)}: ${rbInspect(this)}`, {
        receiver: this,
      });
    }
    this._site = null;
    this._normalizedSite = null;
    this._scheme = null;
    this._user = null;
    this._normalizedScheme = NONE;
    this._normalizedUser = NONE;
    this._uriString = null;
    this._hash = null;
    this._userinfo = null;
    this._normalizedUserinfo = NONE;
    this._authority = null;
    this._password = null;
    this._normalizedAuthority = null;
    this._port = null;
    this._normalizedPassword = NONE;
    this._host = null;
    this._normalizedHost = null;
    this._normalizedPort = NONE;
    this._path = EMPTY_STR;
    this._normalizedPath = null;
    this._normalizedQuery = NONE;
    this._fragment = null;
    this._normalizedFragment = NONE;
    this._query = null;
  }
}

constSet(URI, "NONE", NONE);

/** @noRailsEquivalent CONVERGEABLE prepend-seats-accessor-halves */
const RestoreOnFailure = [
  "scheme",
  "user",
  "password",
  "userinfo",
  "host",
  "authority",
  "origin",
  "port",
  "site",
  "path",
  "query",
  "setQueryValues",
  "requestUri",
  "fragment",
];

interface Restorable {
  isComponentsRestoredElsewhere(): boolean;
  saveComponents(): Components;
  restoreComponents(saved: Components): void;
}

for (const setter of RestoreOnFailure) {
  const descriptor = Object.getOwnPropertyDescriptor(URI.prototype, setter)!;
  const zuper = (descriptor.set ?? descriptor.value) as (this: unknown, value: unknown) => unknown;
  const restoring = function (this: Restorable, value: unknown): unknown {
    if (this.isComponentsRestoredElsewhere()) return zuper.call(this, value);
    const saved = this.saveComponents();
    try {
      return zuper.call(this, value);
    } catch (error) {
      this.restoreComponents(saved);
      throw error;
    }
  };
  Object.defineProperty(
    URI.prototype,
    setter,
    descriptor.set ? { ...descriptor, set: restoring } : { ...descriptor, value: restoring },
  );
}

rbDeclareIvar(URI, "@site", "_site");
rbDeclareIvar(URI, "@normalized_site", "_normalizedSite");
rbDeclareIvar(URI, "@scheme", "_scheme");
rbDeclareIvar(URI, "@user", "_user");
rbDeclareIvar(URI, "@normalized_scheme", "_normalizedScheme");
rbDeclareIvar(URI, "@normalized_user", "_normalizedUser");
rbDeclareIvar(URI, "@uri_string", "_uriString");
rbDeclareIvar(URI, "@hash", "_hash");
rbDeclareIvar(URI, "@userinfo", "_userinfo");
rbDeclareIvar(URI, "@normalized_userinfo", "_normalizedUserinfo");
rbDeclareIvar(URI, "@authority", "_authority");
rbDeclareIvar(URI, "@password", "_password");
rbDeclareIvar(URI, "@normalized_authority", "_normalizedAuthority");
rbDeclareIvar(URI, "@port", "_port");
rbDeclareIvar(URI, "@normalized_password", "_normalizedPassword");
rbDeclareIvar(URI, "@host", "_host");
rbDeclareIvar(URI, "@normalized_host", "_normalizedHost");
rbDeclareIvar(URI, "@normalized_port", "_normalizedPort");
rbDeclareIvar(URI, "@path", "_path");
rbDeclareIvar(URI, "@normalized_path", "_normalizedPath");
rbDeclareIvar(URI, "@normalized_query", "_normalizedQuery");
rbDeclareIvar(URI, "@fragment", "_fragment");
rbDeclareIvar(URI, "@normalized_fragment", "_normalizedFragment");
rbDeclareIvar(URI, "@query", "_query");
rbDeclareIvar(URI, "@validation_deferred", "_validationDeferred");

AddressableSeat.URI = URI;
