import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import mysqlCore from "mysql2";
import mysql from "mysql2/promise";
import { BigDecimal } from "@blazetrails/ruby-compat/big-decimal";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { hasKey } from "@blazetrails/ruby-compat/hash";
import { constDefined, rbClassNewInstance } from "@blazetrails/ruby-compat/include";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { toI } from "@blazetrails/ruby-compat/numeric";
import {
  rbInspect,
  rbObjClassname,
  rtest,
  toS,
  rbObjAsString,
} from "@blazetrails/ruby-compat/object";
import { rbProgname } from "@blazetrails/ruby-compat/process-adapter";
import { Resolv } from "@blazetrails/ruby-compat/resolv";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { TypeError as RbTypeError } from "@blazetrails/ruby-compat/type-error";
import { Date as RubyDate, DateTime, Time } from "@blazetrails/date";
import { Error as Mysql2Error } from "./error.js";
import { mysql2SetLocalInfile } from "./infile.js";
import { Mysql2 } from "./mysql2.js";
import { Result } from "./result.js";
import { Statement } from "./statement.js";

export interface QueryOptions {
  as?: "hash" | "array";
  databaseTimezone?: "utc" | "local";
  applicationTimezone?: "utc" | "local" | null;
  cast?: boolean;
  castBooleans?: boolean;
  cacheRows?: boolean;
  stream?: boolean;
  symbolizeKeys?: boolean;
  [key: string]: unknown;
}

export type Native = [unknown, mysql.FieldPacket[] | undefined];

export interface Mysql2Result<
  Row extends unknown[] | Record<string, unknown> = unknown[] | Record<string, unknown>,
> {
  readonly fields: string[];
  readonly size: number;
  readonly serverFlags: { noGoodIndexUsed: boolean; noIndexUsed: boolean; queryWasSlow: boolean };
  toA(): Row[];
  first(): Row | null;
  count(): number;
  each(opts?: QueryOptions | ((row: Row) => unknown), block?: (row: Row) => unknown): Row[];
  fieldTypes(): Array<string | null>;
  free(): void;
}

export interface Mysql2StreamResult<
  Row extends unknown[] | Record<string, unknown> = unknown[] | Record<string, unknown>,
> extends Omit<Mysql2Result<Row>, "toA" | "first" | "each" | "free"> {
  free(): Promise<void>;
  toA(): Promise<Row[]>;
  first(): Promise<Row | null>;
  each(
    opts?: QueryOptions | ((row: Row) => unknown),
    block?: (row: Row) => unknown,
  ): Promise<Row[]>;
}

export type StreamCommand = {
  once(event: string, listener: (arg: never) => void): unknown;
  stream(): AsyncIterable<unknown[]> & {
    destroy(error: unknown): unknown;
    on(event: "error", listener: (error: unknown) => void): unknown;
  };
};

type QueryCommand = {
  _rows: unknown[];
  _fields: Array<mysql.FieldPacket[] | undefined>;
  _resultIndex: number;
};

type ClientHandshake = {
  handshake: { authPluginName: string };
  sendCredentials(...args: unknown[]): unknown;
};

type CoreConnection = { _command: ClientHandshake; stream: { _host?: string } };

type Handshake = { _handshakePacket?: { serverVersion?: string } };

const CR_CONNECTION_ERROR = 2002;
const CR_CONN_HOST_ERROR = 2003;
const CR_UNKNOWN_HOST = 2005;
const CR_SERVER_GONE_ERROR = 2006;
const CR_SERVER_LOST = 2013;
const CR_SSL_CONNECTION_ERROR = 2026;
const CR_AUTH_PLUGIN_ERR = 2061;

const CLIENT_ERRORS: Record<number, string> = {
  [CR_CONNECTION_ERROR]: "Can't connect to local server through socket '%-.64s' (%d)",
  [CR_CONN_HOST_ERROR]: "Can't connect to server on '%-.64s' (%d)",
  [CR_UNKNOWN_HOST]: "Unknown server host '%-.100s' (%d)",
  [CR_SERVER_GONE_ERROR]: "Server has gone away",
  [CR_SERVER_LOST]: "Lost connection to server during query",
};

const MYSQL_ESCAPES: Record<string, string> = {
  "\0": "\\0",
  "\n": "\\n",
  "\r": "\\r",
  "\\": "\\\\",
  "'": "\\'",
  '"': '\\"',
  "\u001a": "\\Z",
};

function escapeQuotesForMysql(from: string): string {
  return from.includes("'") ? from.replaceAll("'", "''") : from;
}

function escapeStringForMysql(from: string): string {
  let to = "";
  for (const c of from) to += MYSQL_ESCAPES[c] ?? c;
  return to.length === from.length ? from : to;
}
const CR_AUTH_PLUGIN_CANNOT_LOAD = 2059;

const MY_CNF_KEYS: Record<string, string> = {
  user: "user",
  password: "password",
  host: "host",
  port: "port",
  socket: "socketPath",
  database: "database",
  "default-character-set": "charset",
  "connect-timeout": "connectTimeout",
  timeout: "connectTimeout",
  compress: "compress",
  "multi-statements": "multipleStatements",
  "ssl-ca": "ca",
  "ssl-cert": "cert",
  "ssl-key": "key",
  "ssl-cipher": "cipher",
};

const MY_CNF_SSL_KEYS = ["ca", "cert", "key", "cipher"];

async function myLoadDefaults(file: string, groups: string[]): Promise<Options> {
  const defaults: Options = {};
  let group: string | null = null;
  for (const raw of (await File.readAsync(file)).split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#") || line.startsWith(";")) continue;
    const directive = /^!(include|includedir)\s+(.+)$/.exec(line);
    if (directive) {
      const path = File.expandPath(directive[2].trim(), File.dirname(file));
      const files =
        directive[1] === "include"
          ? [path]
          : (await Dir.childrenAsync(path))
              .filter((name) => name.endsWith(".cnf"))
              .sort()
              .map((name) => File.join(path, name));
      for (const included of files) {
        const { ssl, ...rest } = await myLoadDefaults(included, groups);
        Object.assign(defaults, rest);
        if (ssl) defaults.ssl = { ...(defaults.ssl as Options | undefined), ...(ssl as Options) };
      }
      continue;
    }
    const header = /^\[(.+)\]$/.exec(line);
    if (header) {
      group = header[1].trim();
      continue;
    }
    if (group == null || !groups.includes(group)) continue;
    const [, name, value] = /^([^=\s]+)\s*(?:=\s*(.*))?$/.exec(line) ?? [];
    const key = name && MY_CNF_KEYS[name.replace(/_/g, "-")];
    if (!key) continue;
    const v = (value ?? "").replace(/^(["'])(.*)\1$/, "$2");
    if (MY_CNF_SSL_KEYS.includes(key)) {
      defaults.ssl = { ...(defaults.ssl as Options | undefined), [key]: v };
    } else if (key === "port") {
      defaults[key] = Number(v);
    } else if (key === "connectTimeout") {
      defaults[key] = Number(v) * 1000;
    } else if (key === "compress" || key === "multipleStatements") {
      defaults[key] = value == null || !["0", "false", "off"].includes(v.toLowerCase());
    } else {
      defaults[key] = v;
    }
  }
  return defaults;
}

function connectionLost(protocol: Protocol | undefined): boolean {
  return (
    protocol?._closing === true ||
    protocol?._fatalError != null ||
    protocol?._protocolError != null ||
    protocol?.stream?.destroyed === true
  );
}

const CLIENT_AUTH_ERRORS: Record<string, string> = {
  caching_sha2_password: "Authentication requires secure connection.",
  sha256_password: "Authentication requires SSL encryption",
};

/** @noRailsEquivalent PERMANENT */
function clientSideError(e: Error, code: unknown): [number, string] | null {
  switch (code) {
    case "PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED": {
      const plugin = /authentication using (\w+)/.exec(e.message)?.[1] ?? "caching_sha2_password";
      return [
        CR_AUTH_PLUGIN_ERR,
        `Authentication plugin '${plugin}' reported error: ${CLIENT_AUTH_ERRORS[plugin]}`,
      ];
    }
    case "HANDSHAKE_NO_SSL_SUPPORT":
      return [
        CR_SSL_CONNECTION_ERROR,
        "SSL connection error: SSL is required but the server doesn't support it",
      ];
    case "HANDSHAKE_SSL_ERROR":
      return [CR_SSL_CONNECTION_ERROR, `SSL connection error: ${e.message.slice(0, 100)}`];
    default:
      return null;
  }
}

const CR_ERRNOS: Record<string, number> = {
  EAI_AGAIN: CR_UNKNOWN_HOST,
  ENOTFOUND: CR_UNKNOWN_HOST,
  ECONNREFUSED: CR_CONN_HOST_ERROR,
  EHOSTUNREACH: CR_CONN_HOST_ERROR,
  ENETUNREACH: CR_CONN_HOST_ERROR,
  ETIMEDOUT: CR_CONN_HOST_ERROR,
  ERR_SOCKET_BAD_PORT: CR_CONN_HOST_ERROR,
  ECONNRESET: CR_SERVER_LOST,
  PROTOCOL_CONNECTION_LOST: CR_SERVER_LOST,
  PROTOCOL_SEQUENCE_TIMEOUT: CR_SERVER_LOST,
  EPIPE: CR_SERVER_GONE_ERROR,
  PROTOCOL_ENQUEUE_AFTER_QUIT: CR_SERVER_GONE_ERROR,
  PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR: CR_SERVER_GONE_ERROR,
  PROTOCOL_ENQUEUE_HANDSHAKE_TWICE: CR_SERVER_GONE_ERROR,
  POOL_CLOSED: CR_SERVER_GONE_ERROR,
};

const CONNECT_ERRNOS: Record<string, number> = { ...CR_ERRNOS, ENOENT: CR_CONNECTION_ERROR };

const GAI_ERRNOS: Record<number, number> = { [-3001]: -3, [-3007]: -5, [-3008]: -2 };

const CLIENT_FLAGS: Record<string, number> = {
  LONG_PASSWORD: 0x00000001,
  FOUND_ROWS: 0x00000002,
  LONG_FLAG: 0x00000004,
  CONNECT_WITH_DB: 0x00000008,
  NO_SCHEMA: 0x00000010,
  COMPRESS: 0x00000020,
  ODBC: 0x00000040,
  LOCAL_FILES: 0x00000080,
  IGNORE_SPACE: 0x00000100,
  PROTOCOL_41: 0x00000200,
  INTERACTIVE: 0x00000400,
  SSL: 0x00000800,
  IGNORE_SIGPIPE: 0x00001000,
  TRANSACTIONS: 0x00002000,
  RESERVED: 0x00004000,
  SECURE_CONNECTION: 0x00008000,
  MULTI_STATEMENTS: 0x00010000,
  MULTI_RESULTS: 0x00020000,
  PS_MULTI_RESULTS: 0x00040000,
  PLUGIN_AUTH: 0x00080000,
  CONNECT_ATTRS: 0x00100000,
  PLUGIN_AUTH_LENENC_CLIENT_DATA: 0x00200000,
  CAN_HANDLE_EXPIRED_PASSWORDS: 0x00400000,
  SESSION_TRACK: 0x00800000,
  MULTI_FACTOR_AUTHENTICATION: 0x10000000,
  SSL_VERIFY_SERVER_CERT: 0x40000000,
  REMEMBER_OPTIONS: 0x80000000,
};

const MYSQL2_MYSQL_ENC_NAME_TO_RB = new Set(
  "ascii big5 binary cp1250 cp1251 cp1256 cp1257 cp850 cp852 cp866 cp932 eucjpms euckr gb18030 gb2312 gbk greek hebrew koi8r koi8u latin1 latin2 latin5 latin7 macce macroman sjis tis620 ucs2 ujis utf16 utf16le utf32 utf8 utf8mb3 utf8mb4".split(
    " ",
  ),
);

const COM_INIT_DB = 0x02;
const COM_SET_OPTION = 0x1b;

type Protocol = {
  clientEncoding: string;
  addCommand(command: object): void;
  query(
    options: object,
    onResult?: (this: QueryCommand, e?: unknown, infileResult?: unknown) => void,
  ): StreamCommand;
  writePacket(packet: object): void;
  _resetSequenceId(): void;
  handlePacket?: (packet?: EofPacket) => unknown;
  _command?: { next?: unknown; resultsetHeader?: unknown; infileOk?: unknown };
  stream?: {
    destroyed?: boolean;
    removeAllListeners?(): unknown;
    unref?(): unknown;
    write?(chunk: unknown, cb?: (err?: unknown) => void): boolean;
    destroy?(err: unknown): unknown;
  };
  _closing?: boolean;
  _fatalError?: unknown;
  once?(event: "error", listener: (e: { code?: unknown }) => void): unknown;
  off?(event: "error", listener: (e: { code?: unknown }) => void): unknown;
  _protocolError?: unknown;
};
type Packet = { isError(): boolean; asError(encoding: string): Error };
type EofPacket = {
  offset: number;
  end: number;
  buffer: Uint8Array;
  readInt8(): number;
  readInt16(): number;
  readLengthCodedNumber(): number;
  readLengthCodedString(encoding: string): string;
  readString(len: number, encoding: string): string;
  isEOF(): boolean;
  eofWarningCount(): number;
  eofStatusFlags(): number;
};
type NpmConnection = mysql.Connection & {
  connection?: Protocol;
  config?: { typeCast?: unknown; host?: string; socketPath?: string };
} & Handshake;

/** @internal */
export const MYSQL2_MAX_TIME = 315578267999;
/** @internal */
export const MYSQL2_MIN_TIME = 2678400;
const CR_COMMANDS_OUT_OF_SYNC = 2014;
const SERVER_QUERY_NO_GOOD_INDEX_USED = 16;
const SERVER_QUERY_NO_INDEX_USED = 32;
const SERVER_QUERY_WAS_SLOW = 2048;
const SERVER_STATUS_NO_BACKSLASH_ESCAPES = 512;
const SERVER_SESSION_STATE_CHANGED = 1 << 14;

function readOkEx(packet: EofPacket, encoding: string): Array<[number, string]> | null {
  const start = packet.offset;
  try {
    packet.offset += 1;
    packet.readLengthCodedNumber();
    packet.readLengthCodedNumber();
    const serverStatus = packet.readInt16();
    packet.readInt16();
    if (packet.offset >= packet.end) return null;
    packet.readLengthCodedString(encoding);
    if ((serverStatus & SERVER_SESSION_STATE_CHANGED) === 0 || packet.offset >= packet.end) {
      return null;
    }
    const info: Array<[number, string]> = [];
    const length = packet.readLengthCodedNumber();
    const end = packet.offset + length;
    while (packet.offset < end) {
      const type = packet.readInt8();
      const itemLength = packet.readLengthCodedNumber();
      const itemEnd = packet.offset + itemLength;
      if (type === Client.SESSION_TRACK_SYSTEM_VARIABLES) {
        const name = packet.readLengthCodedString(encoding);
        const value = packet.readLengthCodedString(encoding);
        info.push([type, name], [type, value]);
      } else if (type === Client.SESSION_TRACK_GTIDS) {
        packet.offset += 1;
        info.push([type, packet.readLengthCodedString(encoding)]);
      } else if (type === Client.SESSION_TRACK_STATE_CHANGE) {
        info.push([type, packet.readString(itemLength, encoding)]);
      } else {
        info.push([type, packet.readLengthCodedString(encoding)]);
      }
      packet.offset = itemEnd;
    }
    return info;
  } finally {
    packet.offset = start;
  }
}

/** @internal */
export type Field = {
  type: string;
  name: string;
  length?: number;
  string: (encoding?: string) => string | null;
  buffer: () => Uint8Array | null;
};
type TypeCast = (field: Field, next: () => unknown) => unknown;
function cast(
  client: Client,
  queryOptions: QueryOptions,
  field: Field,
  next: () => unknown,
): unknown {
  if (!rtest(queryOptions.cast)) return field.string();
  switch (field.type) {
    case "BIT": {
      if (rtest(queryOptions.castBooleans) && field.length === 1) {
        const raw = field.buffer();
        return raw === null ? null : raw[0] === 1;
      }
      return next();
    }
    case "TINY":
      if (rtest(queryOptions.castBooleans) && field.length === 1) {
        const raw = field.string();
        return raw === null ? null : raw !== "0";
      }
    // eslint-disable-next-line no-fallthrough
    case "SHORT":
    case "LONG":
    case "INT24":
    case "LONGLONG":
    case "YEAR": {
      const raw = next();
      return typeof raw === "string" ? BigInt(raw) : raw;
    }
    case "DECIMAL":
    case "NEWDECIMAL": {
      const raw = next();
      if (typeof raw !== "string") return raw;
      if (!raw.includes(".")) {
        return Number.isSafeInteger(Number(raw)) ? Number(raw) : BigInt(raw);
      } else if (Number(raw) === 0) {
        return new BigDecimal("0.0");
      } else {
        return new BigDecimal(raw);
      }
    }
    case "FLOAT":
    case "DOUBLE": {
      const columnToDouble = next();
      if (columnToDouble === 0) {
        return 0.0;
      } else {
        return columnToDouble;
      }
    }
    case "TIME": {
      const raw = field.string();
      if (raw === null) return null;
      const tokens = /^(\d{1,2}):(\d{1,2}):(\d{1,2})(?:\.(\d{1,6}))?/.exec(raw);
      if (!tokens) return null;
      const [hour, min, sec] = tokens.slice(1, 4).map(Number);
      const msec = Number((tokens[4] ?? "").padEnd(6, "0"));
      let val = Time[queryOptions.databaseTimezone!](2000, 1, 1, hour, min, sec, msec);
      if (queryOptions.applicationTimezone != null) {
        if (queryOptions.applicationTimezone === "local") {
          val = val.getlocal();
        } else {
          val = val.getutc();
        }
      }
      return val;
    }
    case "TIMESTAMP":
    case "DATETIME": {
      const raw = field.string();
      if (raw === null) return null;
      const tokens =
        /^(\d{1,4})-(\d{1,2})-(\d{1,2}) (\d{1,2}):(\d{1,2}):(\d{1,2})(?:\.(\d{1,6}))?/.exec(raw);
      if (!tokens) return null;
      const [year, month, day, hour, min, sec] = tokens.slice(1, 7).map(Number);
      const seconds =
        year * 31557600 + month * 2592000 + day * 86400 + hour * 3600 + min * 60 + sec;
      if (seconds === 0) return null;
      if (month < 1 || day < 1) {
        client.INVALID_DATE ??= new Mysql2.Error(`Invalid date in field '${field.name}': ${raw}`);
        return null;
      }
      if (seconds < MYSQL2_MIN_TIME || seconds > MYSQL2_MAX_TIME) {
        let offset: number | Rational = 0;
        if (queryOptions.databaseTimezone === "local") {
          offset = Client["localOffset"]();
        }
        let val = new DateTime(year, month, day, hour, min, sec, offset);
        if (queryOptions.applicationTimezone != null) {
          if (queryOptions.applicationTimezone === "local") {
            offset = Client["localOffset"]();
            val = val.newOffset(offset);
          } else {
            val = val.newOffset(0);
          }
        }
        return val;
      }
      const msec = Number((tokens[7] ?? "").padEnd(6, "0"));
      let val = Time[queryOptions.databaseTimezone!](year, month, day, hour, min, sec, msec);
      if (queryOptions.applicationTimezone != null) {
        if (queryOptions.applicationTimezone === "local") {
          val = val.getlocal();
        } else {
          val = val.getutc();
        }
      }
      return val;
    }
    case "DATE":
    case "NEWDATE": {
      const raw = field.string();
      if (raw === null) return null;
      const tokens = /^(\d{1,4})-(\d{1,2})-(\d{1,2})/.exec(raw);
      if (!tokens) return null;
      const [year, month, day] = tokens.slice(1, 4).map(Number);
      if (year + month + day === 0) return null;
      if (month < 1 || day < 1) {
        client.INVALID_DATE ??= new Mysql2.Error(`Invalid date in field '${field.name}': ${raw}`);
        return null;
      }
      return new RubyDate(year, month, day).toDate();
    }
    case "JSON":
      return field.string("utf8");
    default:
      return next();
  }
}

/** @internal */
export function bind(value: unknown): unknown {
  if (typeof value === "function") {
    throw new TypeError(
      "Bind parameters must not contain function(s). To pass the body of a function as a string call .toString() first",
    );
  }
  if (value instanceof Number) return value.valueOf();
  if (value instanceof Time || value instanceof DateTime) {
    return value.strftime("%Y-%m-%d %H:%M:%S.%6N");
  }
  if (value instanceof Temporal.PlainDate) return value.toString();
  if (value instanceof BigDecimal) return value.toString();
  return value;
}

type Options = Record<string, unknown>;

const CLIENT_ONLY_FLAGS = ["SSL_VERIFY_SERVER_CERT", "REMEMBER_OPTIONS"];

declare module "./mysql2.js" {
  interface Mysql2Namespace {
    Client: typeof Client;
  }
}

export class Client {
  static readonly COMPRESS = CLIENT_FLAGS.COMPRESS;
  static readonly FOUND_ROWS = CLIENT_FLAGS.FOUND_ROWS;
  static readonly MULTI_STATEMENTS = CLIENT_FLAGS.MULTI_STATEMENTS;
  static readonly OPTION_MULTI_STATEMENTS_ON = 0;
  static readonly OPTION_MULTI_STATEMENTS_OFF = 1;
  static readonly SSL_MODE_DISABLED = 1;
  static readonly SSL_MODE_PREFERRED = 2;
  static readonly SSL_MODE_REQUIRED = 3;
  static readonly SSL_MODE_VERIFY_CA = 4;
  static readonly SSL_MODE_VERIFY_IDENTITY = 5;
  static readonly SESSION_TRACK = CLIENT_FLAGS.SESSION_TRACK;
  static readonly SESSION_TRACK_SYSTEM_VARIABLES = 0;
  static readonly SESSION_TRACK_SCHEMA = 1;
  static readonly SESSION_TRACK_STATE_CHANGE = 2;
  static readonly SESSION_TRACK_GTIDS = 3;
  static readonly SESSION_TRACK_TRANSACTION_CHARACTERISTICS = 4;
  static readonly SESSION_TRACK_TRANSACTION_STATE = 5;

  private static _defaultQueryOptions: QueryOptions | undefined;

  queryOptions: QueryOptions;
  readTimeout: number | null;
  affectedRows = 0;
  lastId = 0;
  private _warningCount = 0;
  private _info: string | null = null;
  private sessionTrackInfo: Array<[number, string]> | null = null;
  private currentQueryOptions: QueryOptions | undefined;
  private nextResults: Array<Native | globalThis.Error> = [];
  private currentResult: Native | undefined;
  private serverStatus = 0;
  private activeResult: Result | undefined;
  private _automaticClose = true;
  private connectTimeout: number | undefined;
  private writeTimeout: number | undefined;
  private localInfile: boolean | undefined;
  private reconnect: boolean | undefined;
  /** @internal */
  private connected = false;
  private secureAuth: boolean | undefined;
  private enableCleartextPlugin: boolean | undefined;
  private defaultFile: string | undefined;
  private defaultGroup: string | undefined;
  private initCommand: string | undefined;
  private defaultAuth: string | undefined;
  private charsetName: string | undefined;
  private ssl:
    | {
        key: string | null;
        cert: string | null;
        ca: string | null;
        capath: string | null;
        cipher: string | null;
      }
    | undefined;
  private sslMode: number | undefined;
  /** @internal */
  connection!: NpmConnection;
  /** @internal */
  INVALID_DATE: Error | undefined;

  static defaultQueryOptions(): QueryOptions {
    return (this._defaultQueryOptions ||= {
      as: "hash",
      castBooleans: false,
      symbolizeKeys: false,
      databaseTimezone: "local",
      applicationTimezone: null,
      cacheRows: true,
      connectFlags:
        CLIENT_FLAGS.REMEMBER_OPTIONS |
        CLIENT_FLAGS.LONG_PASSWORD |
        CLIENT_FLAGS.LONG_FLAG |
        CLIENT_FLAGS.TRANSACTIONS |
        CLIENT_FLAGS.PROTOCOL_41 |
        CLIENT_FLAGS.SECURE_CONNECTION |
        CLIENT_FLAGS.CONNECT_ATTRS,
      cast: true,
      defaultFile: null,
      defaultGroup: null,
    });
  }

  private connectArgs: Parameters<Client["connect"]>;

  protected constructor(opts: Options = {}) {
    if (opts === null || typeof opts !== "object" || Array.isArray(opts)) {
      throw new Mysql2Error("Options parameter must be a Hash");
    }

    opts = { ...opts };
    this.readTimeout = null;
    this.queryOptions = { ...Client.defaultQueryOptions() };
    Object.assign(this.queryOptions, opts);

    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- opts can hold { k: undefined } for an absent keyword, which hasKey reads as absent
    if (!hasKey(opts, "connectTimeout")) opts.connectTimeout = 120;

    for (const key of [
      ...["reconnect", "connectTimeout", "localInfile", "readTimeout", "writeTimeout"],
      ...["defaultFile", "defaultGroup", "secureAuth", "initCommand", "automaticClose"],
      ...["enableCleartextPlugin", "defaultAuth"],
    ]) {
      // eslint-disable-next-line blazetrails/ruby-compat-native-required -- opts can hold { k: undefined } for an absent keyword, which hasKey reads as absent
      if (!hasKey(opts, key)) continue;

      switch (key) {
        case "reconnect":
          this.setReconnect(rtest(opts[key]));
          break;
        case "localInfile":
          this.setLocalInfile(rtest(opts[key]));
          break;
        case "secureAuth":
          this.setSecureAuth(rtest(opts[key]));
          break;
        case "automaticClose":
          this.automaticClose = rtest(opts[key]);
          break;
        case "enableCleartextPlugin":
          this.setEnableCleartextPlugin(rtest(opts[key]));
          break;
        case "connectTimeout":
          if (opts[key] != null) this.setConnectTimeout(kernelInteger(opts[key]));
          break;
        case "readTimeout":
          if (opts[key] != null) this.setReadTimeout(kernelInteger(opts[key]));
          break;
        case "writeTimeout":
          if (opts[key] != null) this.setWriteTimeout(kernelInteger(opts[key]));
          break;
        case "defaultFile":
          this.setDefaultFile(opts[key] as string | null);
          break;
        case "defaultGroup":
          this.setDefaultGroup(opts[key] as string | null);
          break;
        case "initCommand":
          this.setInitCommand(opts[key] as string | null);
          break;
        case "defaultAuth":
          this.setDefaultAuth(opts[key] as string | null);
          break;
      }
    }

    this.setCharsetName((rtest(opts.encoding) ? opts.encoding : "utf8") as string);

    let mode: number | undefined;
    if (rtest(opts.sslMode)) mode = this.parseSslMode(opts.sslMode);
    if (
      (mode === Client.SSL_MODE_VERIFY_CA || mode === Client.SSL_MODE_VERIFY_IDENTITY) &&
      !rtest(opts.sslca)
    ) {
      opts.sslca = this.findDefaultCaPath();
    }

    const sslOptions = ["sslkey", "sslcert", "sslca", "sslcapath", "sslcipher"].map(
      (k) => (opts[k] ?? null) as string | null,
    );
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- opts can hold { k: undefined } for an absent keyword, which hasKey reads as absent
    if (sslOptions.some((o) => rtest(o)) || hasKey(opts, "sslverify")) {
      this.sslSet(
        ...(sslOptions as [
          string | null,
          string | null,
          string | null,
          string | null,
          string | null,
        ]),
      );
    }
    if (mode != null) this.setSslMode(mode);

    let flags: number;
    if (Array.isArray(opts.flags)) {
      flags = this.parseFlagsArray(opts.flags, this.queryOptions.connectFlags as number);
    } else if (typeof opts.flags === "string") {
      flags = this.parseFlagsArray(opts.flags.split(" "), this.queryOptions.connectFlags as number);
    } else if (typeof opts.flags === "number") {
      flags = (this.queryOptions.connectFlags as number) | opts.flags;
    } else {
      flags = this.queryOptions.connectFlags as number;
    }

    if (rtest(opts.sslverify)) flags |= CLIENT_FLAGS.SSL_VERIFY_SERVER_CERT;

    if (
      // eslint-disable-next-line blazetrails/ruby-compat-native-required -- queryOptions can hold { k: undefined } for an absent keyword, which hasKey reads as absent
      ["user", "pass", "hostname", "dbname", "db", "sock"].some((k) => hasKey(this.queryOptions, k))
    ) {
      warn("============= WARNING FROM mysql2 =============");
      warn(
        "The options :user, :pass, :hostname, :dbname, :db, and :sock are deprecated and will be removed at some point in the future.",
      );
      warn(
        "Instead, please use :username, :password, :host, :port, :database, :socket, :flags for the options.",
      );
      warn("============= END WARNING FROM mysql2 =========");
    }

    let user = (rtest(opts.username) ? opts.username : opts.user) as string | null | undefined;
    let pass = (rtest(opts.password) ? opts.password : opts.pass) as string | null | undefined;
    let host = (rtest(opts.host) ? opts.host : opts.hostname) as string | null | undefined;
    let port = opts.port as number | null | undefined;
    let database = (
      rtest(opts.database) ? opts.database : rtest(opts.dbname) ? opts.dbname : opts.db
    ) as string | null | undefined;
    let socket = (rtest(opts.socket) ? opts.socket : opts.sock) as string | null | undefined;

    if (user != null) user = String(user);
    if (pass != null) pass = String(pass);
    if (host != null) host = String(host);
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- a database.yml or ENV port is a String; String#to_i answers 0 where Math.trunc answers NaN
    if (port != null) port = Number(toI(port));
    if (database != null) database = String(database);
    if (socket != null) socket = String(socket);
    const connAttrs = this.parseConnectAttrs(opts.connectAttrs as Options | null | undefined);

    this.connectArgs = [
      user ?? null,
      pass ?? null,
      host ?? null,
      port ?? null,
      database ?? null,
      socket ?? null,
      flags,
      connAttrs,
    ];
  }

  static async new<T extends Client>(this: { prototype: T }, opts: object = {}): Promise<T> {
    const client = rbClassNewInstance(this, opts);
    await client.connect(...client.connectArgs);
    return client;
  }

  parseSslMode(mode: unknown): number | undefined {
    const m = (isSymbol(mode) ? symbolToS(mode) : toS(mode)).toUpperCase();
    const modes = Client as unknown as Record<string, number | undefined>;
    if (m.startsWith("SSL_MODE_")) {
      if (constDefined(Client, m)) return modes[m];
    } else {
      const x = "SSL_MODE_" + m;
      if (constDefined(Client, x)) return modes[x];
    }
    warn(`Unknown MySQL ssl_mode flag: ${isSymbol(mode) ? symbolToS(mode) : toS(mode)}`);
    return undefined;
  }

  findDefaultCaPath(): string | undefined {
    return [
      "/etc/ssl/certs/ca-certificates.crt",
      "/etc/pki/tls/certs/ca-bundle.crt",
      "/etc/ssl/ca-bundle.pem",
      "/etc/ssl/cert.pem",
    ].find((f) => File.isExist(f));
  }

  private setReconnect(value: boolean): boolean {
    return this._mysqlClientOptions("reconnect", value);
  }

  private setLocalInfile(value: boolean): boolean {
    return this._mysqlClientOptions("localInfile", value);
  }

  private setConnectTimeout(value: number | bigint): boolean {
    if (typeof value !== "number") {
      throw new RbTypeError("wrong argument type Integer (expected Integer)");
    }
    if (value < 0) {
      throw new Mysql2Error(`connect_timeout must be a positive integer, you passed ${value}`);
    }
    return this._mysqlClientOptions("connectTimeout", value);
  }

  private setReadTimeout(value: number | bigint): boolean {
    if (typeof value !== "number") {
      throw new RbTypeError("wrong argument type Integer (expected Integer)");
    }
    if (value < 0) {
      throw new Mysql2Error(`read_timeout must be a positive integer, you passed ${value}`);
    }
    this.readTimeout = value;
    return this._mysqlClientOptions("readTimeout", value);
  }

  private setWriteTimeout(value: number | bigint): boolean {
    if (typeof value !== "number") {
      throw new RbTypeError("wrong argument type Integer (expected Integer)");
    }
    if (value < 0) {
      throw new Mysql2Error(`write_timeout must be a positive integer, you passed ${value}`);
    }
    return this._mysqlClientOptions("writeTimeout", value);
  }

  private setCharsetName(value: string): string {
    if (typeof value !== "string") {
      throw new TypeError(`wrong argument type ${rbObjClassname(value)} (expected String)`);
    }
    if (!MYSQL2_MYSQL_ENC_NAME_TO_RB.has(value)) {
      throw new Mysql2Error(`Unsupported charset: '${rbInspect(value)}'`);
    }
    this.charsetName = value;
    return value;
  }

  private sslSet(
    key: string | null,
    cert: string | null,
    ca: string | null,
    capath: string | null,
    cipher: string | null,
  ): this {
    this.ssl = { key, cert, ca, capath, cipher };
    return this;
  }

  private setSslMode(setting: number): number {
    const val = setting;
    if (
      val !== Client.SSL_MODE_DISABLED &&
      val !== Client.SSL_MODE_PREFERRED &&
      val !== Client.SSL_MODE_REQUIRED &&
      val !== Client.SSL_MODE_VERIFY_CA &&
      val !== Client.SSL_MODE_VERIFY_IDENTITY
    ) {
      throw new Mysql2Error(
        `ssl_mode= takes DISABLED, PREFERRED, REQUIRED, VERIFY_CA, VERIFY_IDENTITY, you passed: ${val}`,
      );
    }
    this.sslMode = val;
    return 0;
  }

  private setSecureAuth(value: boolean): boolean {
    return this._mysqlClientOptions("secureAuth", value);
  }

  private setDefaultFile(value: string | null): boolean {
    return this._mysqlClientOptions("defaultFile", value);
  }

  private setDefaultGroup(value: string | null): boolean {
    return this._mysqlClientOptions("defaultGroup", value);
  }

  private setInitCommand(value: string | null): boolean {
    return this._mysqlClientOptions("initCommand", value);
  }

  private setDefaultAuth(value: string | null): boolean {
    return this._mysqlClientOptions("defaultAuth", value);
  }

  private setEnableCleartextPlugin(value: boolean): boolean {
    return this._mysqlClientOptions("enableCleartextPlugin", value);
  }

  private _mysqlClientOptions(opt: string, value: unknown): boolean {
    if (value == null) return false;
    (this as Options)[opt] =
      typeof value === "number" || typeof value === "boolean" ? value : rbObjAsString(value);
    return true;
  }

  parseFlagsArray(flags: string[], initial = 0): number {
    return flags.reduce((memo, f) => {
      const fneg = f.startsWith("-") ? f.slice(1) : null;
      if (fneg != null && /^\w+$/.test(fneg) && Object.hasOwn(CLIENT_FLAGS, fneg)) {
        return memo & ~CLIENT_FLAGS[fneg];
      } else if (f != null && /^\w+$/.test(f) && Object.hasOwn(CLIENT_FLAGS, f)) {
        return memo | CLIENT_FLAGS[f];
      } else {
        warn(`Unknown MySQL connection flag: '${f}'`);
        return memo;
      }
    }, initial);
  }

  parseConnectAttrs(connAttrs: Options | null | undefined): Record<string, string> {
    if (CLIENT_FLAGS.CONNECT_ATTRS === 0) return {};

    connAttrs ||= {};
    if (!rtest(connAttrs.program_name)) connAttrs.program_name = rbProgname();
    const hash: Record<string, string> = {};
    for (const [key, value] of Object.entries(connAttrs)) {
      hash[toS(key)] = rbObjAsString(value);
    }
    return hash;
  }

  query(sql: string, options: QueryOptions & { stream: true }): Promise<Mysql2StreamResult | null>;
  query(sql: string, options?: QueryOptions): Promise<Mysql2Result | null>;
  query(
    sql: string,
    options: QueryOptions = {},
  ): Promise<Mysql2Result | Mysql2StreamResult | null> {
    return this._query(sql, { ...this.queryOptions, ...options });
  }

  private static localOffset(): Rational {
    return new Rational(Time.local(2010).utcOffset, 86400);
  }

  private async connect(
    user: string | null,
    pass: string | null,
    host: string | null,
    port: number | null,
    database: string | null,
    socket: string | null,
    flags: number,
    connAttrs: Record<string, string>,
  ): Promise<void> {
    const config: Options = { supportBigNumbers: true };
    if (host != null && host !== "localhost") socket = null;
    const args = { user, password: pass, host, port, database, socketPath: socket };
    for (const [key, value] of Object.entries(args)) if (value != null) config[key] = value;
    if (this.connectTimeout != null) config.connectTimeout = this.connectTimeout * 1000;
    if (this.charsetName != null) config.charset = this.charsetName;
    if (this.secureAuth != null) config.insecureAuth = !this.secureAuth;
    const sslMode = this.sslMode ?? Client.SSL_MODE_PREFERRED;
    let sslDefaults: unknown;
    if (this.defaultFile != null) {
      const group = this.defaultGroup;
      let defaults = await myLoadDefaults(this.defaultFile, [
        "client",
        ...(group != null ? [group] : []),
      ]);
      ({ ssl: sslDefaults, ...defaults } = defaults);
      if (sslMode === Client.SSL_MODE_DISABLED) sslDefaults = undefined;
      for (const [key, value] of Object.entries(defaults)) {
        if (Object.hasOwn(args, key)) config[key] ??= value;
        else config[key] = value;
      }
    }
    if (this.enableCleartextPlugin != null) {
      config.enableCleartextPlugin = this.enableCleartextPlugin;
    }
    if (this.enableCleartextPlugin !== true) {
      config.authPlugins = {
        mysql_clear_password: () => () => {
          throw Mysql2Error.newWithArgs(
            "Authentication plugin 'mysql_clear_password' cannot be loaded: plugin not enabled",
            0,
            CR_AUTH_PLUGIN_CANNOT_LOAD,
            "HY000",
          );
        },
      };
    }
    config.infileStreamFactory = mysql2SetLocalInfile();
    if (this.localInfile === true) flags |= CLIENT_FLAGS.LOCAL_FILES;
    if (this.localInfile === false) flags &= ~CLIENT_FLAGS.LOCAL_FILES;
    const isSocket = config.socketPath != null && sslMode <= Client.SSL_MODE_PREFERRED;
    if (
      !isSocket &&
      (this.ssl !== undefined || sslDefaults !== undefined || sslMode > Client.SSL_MODE_PREFERRED)
    ) {
      const { key, cert, ca, cipher } = { ...this.ssl, ...(sslDefaults as typeof this.ssl) };
      const verifyIdentity =
        (flags & CLIENT_FLAGS.SSL_VERIFY_SERVER_CERT) !== 0 ||
        sslMode === Client.SSL_MODE_VERIFY_IDENTITY;
      const ssl: Options = {
        rejectUnauthorized: verifyIdentity || sslMode === Client.SSL_MODE_VERIFY_CA,
        verifyIdentity,
      };
      if (key != null) ssl.key = await File.readAsync(key);
      if (cert != null) ssl.cert = await File.readAsync(cert);
      if (ca != null) ssl.ca = await File.readAsync(ca);
      if (cipher != null) ssl.ciphers = cipher;
      config.ssl = ssl;
    }
    config.connectAttributes = connAttrs;
    config.flags = Object.keys(CLIENT_FLAGS).filter(
      (name) => !CLIENT_ONLY_FLAGS.includes(name) && (flags & CLIENT_FLAGS[name]) !== 0,
    );
    if ((flags & CLIENT_FLAGS.IGNORE_SPACE) === 0) (config.flags as string[]).push("-IGNORE_SPACE");
    if ((flags & CLIENT_FLAGS.COMPRESS) !== 0) config.compress = true;
    if (this.localInfile === false) (config.flags as string[]).push("-LOCAL_FILES");

    if (
      !isSocket &&
      this.ssl === undefined &&
      sslDefaults === undefined &&
      sslMode === Client.SSL_MODE_PREFERRED
    ) {
      config.ssl = { rejectUnauthorized: false };
    }
    const defaultAuth = this.defaultAuth;
    const createConnection = async () => {
      const isAddressVerified =
        (config.ssl as Options | undefined)?.verifyIdentity === true &&
        [Resolv.IPv4.Regex, Resolv.IPv6.Regex].some((regex) => regex.test(String(config.host)));
      if (defaultAuth == null && !isAddressVerified) {
        return mysql.createConnection(config as mysql.ConnectionOptions);
      }
      return new Promise<mysql.Connection>((resolve, reject) => {
        const core = mysqlCore.createConnection(config as mysql.ConnectionOptions);
        const { _command: handshake, stream } = core as unknown as CoreConnection;
        if (isAddressVerified) stream._host = String(config.host);
        if (defaultAuth != null) {
          const sendCredentials = handshake.sendCredentials;
          handshake.sendCredentials = function (this: ClientHandshake, ...args: unknown[]) {
            this.handshake.authPluginName = defaultAuth;
            return sendCredentials.apply(this, args);
          };
        }
        const onError = (e: unknown) => {
          core.off("connect", onConnect);
          reject(e);
        };
        const onConnect = () => {
          core.off("error", onError);
          resolve(core.promise());
        };
        core.once("connect", onConnect);
        core.once("error", onError);
      });
    };
    const connection = (await createConnection()
      .catch((e: unknown) => {
        if (sslMode !== Client.SSL_MODE_PREFERRED) throw e;
        if ((e as { code?: unknown }).code !== "HANDSHAKE_NO_SSL_SUPPORT") throw e;
        delete config.ssl;
        return createConnection();
      })
      .catch((e: unknown) => this.raiseMysql2Error(e, config, CONNECT_ERRNOS))) as NpmConnection;
    this.connection = connection;
    this.connected = true;
    if (this.initCommand != null) {
      await connection.query(this.initCommand).catch((e: unknown) => this.raiseMysql2Error(e));
    }

    const protocol = connection.connection;
    const stream = protocol?.stream;
    const write = stream?.write;
    if (this.writeTimeout != null && typeof write === "function") {
      const timeout = this.writeTimeout * 1000;
      stream!.write = (chunk, cb) => {
        const timer = setTimeout(() => {
          const error = new globalThis.Error(CLIENT_ERRORS[CR_SERVER_LOST]);
          this.connected = false;
          stream!.destroy?.(
            Object.assign(error, { code: "PROTOCOL_CONNECTION_LOST", fatal: true }),
          );
        }, timeout);
        return write.call(stream, chunk, (err?: unknown) => {
          clearTimeout(timer);
          cb?.(err);
        });
      };
    }
    const handlePacket = protocol?.handlePacket;
    if (typeof handlePacket === "function") {
      protocol!.handlePacket = (packet) => {
        if (packet?.isEOF() && packet.end - packet.offset >= 5) {
          this._warningCount = packet.eofWarningCount();
          this.serverStatus = packet.eofStatusFlags();
        }
        const command = protocol!._command;
        if (
          packet?.buffer[packet.offset] === 0 &&
          command !== undefined &&
          (command.next === command.resultsetHeader || command.next === command.infileOk)
        ) {
          this.sessionTrackInfo = readOkEx(packet, protocol!.clientEncoding);
        }
        return handlePacket.call(protocol, packet);
      };
    }
    if (connection.config) {
      connection.config.typeCast = (field: Field, next: () => unknown) =>
        this.typeCast(this.queryOptions)(field, next);
    }
    if (!this._automaticClose) this.automaticClose = false;
  }

  /** @internal */
  typeCast(queryOptions: QueryOptions): TypeCast {
    return (field, next) => cast(this, queryOptions, field, next);
  }

  private async _query(
    sql: string,
    opts: QueryOptions,
  ): Promise<Mysql2Result | Mysql2StreamResult | null> {
    if (
      this.reconnect === true &&
      (!this.connected || connectionLost(this.connection.connection))
    ) {
      await this.connect(...this.connectArgs);
    }
    this.requireConnected();
    if (typeof sql !== "string") {
      throw new TypeError(`wrong argument type ${rbObjClassname(sql)} (expected String)`);
    }
    this.currentQueryOptions = opts;
    if (this.activeResult || this.nextResults.length > 0) {
      throw Mysql2Error.newWithArgs(
        "Commands out of sync; you can't run this command now",
        this.mysqlGetServerVersion(),
        CR_COMMANDS_OUT_OF_SYNC,
        "HY000",
      );
    }
    const options = { ...this.options(sql, opts), typeCast: (field: Field) => field.string() };
    if (opts.stream === true) {
      return this.useResult(this.connection.connection!.query(options), opts);
    }
    const results = await new Promise<Array<Native | globalThis.Error>>((resolve) => {
      this.connection.connection!.query(
        options,
        function (this: QueryCommand, e?: unknown, infileResult?: unknown) {
          const sets: Array<Native | globalThis.Error> = this._rows.map((rows, i) => [
            rows,
            this._fields[i],
          ]);
          if (e != null) {
            const failed = this._rows.indexOf(infileResult);
            sets.splice(failed < 0 ? this._resultIndex : failed, Infinity, e as globalThis.Error);
          }
          resolve(sets);
        },
      );
    });
    const first = results.shift();
    if (first !== undefined && !Array.isArray(first)) this.raiseMysql2Error(first);
    this.currentResult = first;
    this.nextResults = results;
    return this.storeResult();
  }

  /** @internal */
  options(sql: string, queryOptions: QueryOptions): mysql.QueryOptions {
    this.INVALID_DATE = undefined;
    const typeCast = this.typeCast(queryOptions);
    const rowsAsArray = queryOptions.as === "array";
    return this.readTimeout != null
      ? { sql, rowsAsArray, typeCast, jsonStrings: true, timeout: this.readTimeout * 1000 }
      : { sql, rowsAsArray, typeCast, jsonStrings: true };
  }

  /** @internal */
  mysqlResultToObj(
    [rawResult, rawFields]: Native,
    queryOptions?: QueryOptions,
  ): Mysql2Result | null {
    let result = rawResult as Array<unknown[] | Record<string, unknown>> | mysql.ResultSetHeader;
    let fields = rawFields;
    if (
      Array.isArray(rawFields) &&
      (Array.isArray(rawFields[0]) || rawFields[0] === undefined) &&
      Array.isArray(rawResult)
    ) {
      result = (rawResult as unknown[])[0] as typeof result;
      fields = rawFields[0];
      this.nextResults = (rawResult as unknown[])
        .slice(1)
        .map((r, i) => [r, rawFields[i + 1] as unknown as mysql.FieldPacket[] | undefined]);
    }
    const error = this.INVALID_DATE;
    this.INVALID_DATE = undefined;
    if (Array.isArray(result)) {
      const resultObj = new Result(
        (fields ?? []).map((field) => field.name),
        result,
        error,
        queryOptions && this,
        queryOptions && { ...queryOptions },
        fields,
      );
      this.setServerQueryFlags(resultObj);
      return resultObj as unknown as Mysql2Result;
    }
    this.affectedRows = result.affectedRows ?? 0;
    this._warningCount = result.warningStatus ?? 0;
    this.serverStatus = result.serverStatus ?? this.serverStatus;
    this._info = result.info || null;
    if (result.insertId !== undefined) this.lastId = result.insertId;
    return null;
  }

  /** @internal */
  async useResult(
    command: StreamCommand,
    queryOptions: QueryOptions,
  ): Promise<Mysql2StreamResult | null> {
    const stream = command.stream();
    const rows = stream[Symbol.asyncIterator]();
    const protocol = this.connection.connection!;
    const lost = (e: { code?: unknown }) => {
      const error = new globalThis.Error(CLIENT_ERRORS[CR_SERVER_LOST]);
      stream.destroy(Object.assign(error, { code: e.code, cause: e }));
    };
    protocol.once?.("error", lost);
    const unbind = () => protocol.off?.("error", lost);
    command.once("end", unbind);
    command.once("error", unbind);
    const fields = await new Promise<mysql.FieldPacket[] | null>((resolve, reject) => {
      command.once("fields", resolve);
      command.once("end", () => resolve(null));
      command.once("error", reject);
      stream.on("error", reject);
      if (connectionLost(protocol)) {
        const error = new globalThis.Error(CLIENT_ERRORS[CR_SERVER_GONE_ERROR]);
        reject(Object.assign(error, { errno: CR_SERVER_GONE_ERROR }));
      }
    }).catch((e: unknown) => this.raiseMysql2Error(e));
    if (fields == null) {
      const header = await rows.next().catch((e: unknown) => this.raiseMysql2Error(e));
      return this.mysqlResultToObj([header.value, undefined]) as null;
    }
    const resultObj = new Result(
      fields.map((field) => field.name),
      [],
      undefined,
      this,
      queryOptions,
      fields,
    );
    resultObj.streamRows = rows;
    this.setServerQueryFlags(resultObj);
    this.activeResult = resultObj;
    return resultObj as unknown as Mysql2StreamResult;
  }

  /** @internal */
  setServerQueryFlags(result: Result): void {
    result.serverFlags = {
      noGoodIndexUsed: (this.serverStatus & SERVER_QUERY_NO_GOOD_INDEX_USED) !== 0,
      noIndexUsed: (this.serverStatus & SERVER_QUERY_NO_INDEX_USED) !== 0,
      queryWasSlow: (this.serverStatus & SERVER_QUERY_WAS_SLOW) !== 0,
    };
  }

  /** @internal */
  freeResult(result: Result): void {
    if (this.activeResult === result) this.activeResult = undefined;
  }

  async prepare(sql: string): Promise<Statement> {
    this.requireConnected();
    const stmt = await this.connection
      .prepare(this.options(sql, this.queryOptions))
      .catch((e: unknown) => this.raiseMysql2Error(e));
    return new Statement(this, sql, stmt as unknown as ConstructorParameters<typeof Statement>[2]);
  }

  abandonResultsBang(): void {
    while (this.isMoreResults()) {
      this.nextResult();
      this.storeResult();
    }
  }

  isMoreResults(): boolean {
    return this.nextResults.length > 0;
  }

  nextResult(): boolean {
    const next = this.nextResults.shift();
    if (next === undefined) return false;
    if (!Array.isArray(next)) {
      this.nextResults = [];
      this.raiseMysql2Error(next);
    }
    this.currentResult = next;
    return true;
  }

  storeResult(): Mysql2Result | null {
    const result = this.currentResult;
    this.currentResult = undefined;
    if (result === undefined) return null;
    return this.mysqlResultToObj(result, this.currentQueryOptions);
  }

  static escape(str: string): string {
    if (typeof str !== "string") {
      throw new TypeError(`wrong argument type ${rbObjClassname(str)} (expected String)`);
    }
    return escapeStringForMysql(str);
  }

  escape(str: string): string {
    this.requireConnected();
    if (typeof str !== "string") {
      throw new TypeError(`wrong argument type ${rbObjClassname(str)} (expected String)`);
    }
    if ((this.serverStatus & SERVER_STATUS_NO_BACKSLASH_ESCAPES) !== 0) {
      return escapeQuotesForMysql(str);
    }
    return escapeStringForMysql(str);
  }

  queryInfo(): Record<string, number> {
    const info = this.queryInfoString();
    if (!info) return {};

    const infoHash: Record<string, number> = {};
    const s = info.split(/\s+/).filter((x) => x !== "");
    for (let i = 0; i < s.length; i += 2) {
      infoHash[s[i].toLowerCase().replaceAll(":", "")] = Number(toI(s[i + 1] ?? ""));
    }
    return infoHash;
  }

  queryInfoString(): string | null {
    return this._info;
  }

  threadId(): number {
    this.requireConnected();
    return this.connection.threadId;
  }

  sslCipher(): string | null {
    const stream = this.connection.connection?.stream as { getCipher?(): { name: string } };
    return stream?.getCipher?.()?.name ?? null;
  }

  sessionTrack(type: number): string[] | null {
    this.requireConnected();
    const rbAry = (this.sessionTrackInfo ?? []).filter(([t]) => t === type).map(([, data]) => data);
    return rbAry.length === 0 ? null : rbAry;
  }

  async selectDb(db: string): Promise<string> {
    this.requireConnected();
    if (typeof db !== "string") {
      throw new TypeError(`no implicit conversion of ${rbObjClassname(db)} into String`);
    }
    await new Promise<void>((resolve, reject) => {
      this.connection.connection!.addCommand({
        onResult: reject,
        execute(packet: Packet | undefined, connection: Protocol): boolean {
          if (packet === undefined) {
            const name = Buffer.from(db, "utf8");
            const buffer = Buffer.concat([Buffer.from([0, 0, 0, 0, COM_INIT_DB]), name]);
            buffer.writeUIntLE(name.length + 1, 0, 3);
            connection._resetSequenceId();
            connection.writePacket({
              buffer,
              length: () => buffer.length,
              writeHeader: (sequenceId: number) => buffer.writeUInt8(sequenceId, 3),
            });
            return false;
          }
          if (packet.isError()) reject(packet.asError(connection.clientEncoding));
          else resolve();
          return true;
        },
      });
    }).catch((e: unknown) => this.raiseMysql2Error(e));
    return db;
  }

  get warningCount(): number {
    return this._warningCount;
  }

  get automaticClose(): boolean {
    return this._automaticClose;
  }

  set automaticClose(value: unknown) {
    this._automaticClose = rtest(value);
    if (this._automaticClose) return;
    const stream = this.connection?.connection?.stream;
    stream?.removeAllListeners?.();
    stream?.unref?.();
  }

  async close(): Promise<void> {
    this.connected = false;
    this.reconnect = false;
    await this.connection.end();
  }

  isClosed(): boolean {
    return !this.connected;
  }

  async ping(): Promise<boolean> {
    if (this.isClosed()) {
      return false;
    } else {
      const alive = await this.connection.ping().then(
        () => true,
        () => {
          this.connected = !connectionLost(this.connection.connection);
          return false;
        },
      );
      if (alive || this.reconnect !== true) return alive;
      return await this.connect(...this.connectArgs).then(
        () => true,
        () => false,
      );
    }
  }

  serverInfo(): { id: number; version: string | null } {
    this.requireConnected();
    return { id: this.mysqlGetServerVersion(), version: this.mysqlGetServerInfo() };
  }

  private requireConnected(): void {
    if (!this.connected && this.reconnect !== true) {
      throw new Mysql2Error("MySQL client is not connected");
    }
  }

  private mysqlGetServerInfo(): string | null {
    const handshake = (this.connection?.connection as Handshake | undefined) ?? this.connection;
    return handshake?._handshakePacket?.serverVersion ?? null;
  }

  private mysqlGetServerVersion(): number {
    const [major, minor, patch] = (
      /(\d+)\.(\d+)\.(\d+)/.exec((this.mysqlGetServerInfo() ?? "").replace(/^5\.5\.5-/, "")) ?? [
        0, 0, 0, 0,
      ]
    )
      .slice(1)
      .map(Number);
    return major * 10000 + minor * 100 + patch;
  }

  /** @internal */
  raiseMysql2Error(
    e: unknown,
    config: { host?: string; socketPath?: string } | undefined = this.connection?.config,
    errnos: Record<string, number> = CR_ERRNOS,
  ): never {
    if (!(e instanceof globalThis.Error)) throw e;
    if (connectionLost(this.connection?.connection)) this.connected = false;
    const { code, sqlState } = e as { code?: unknown; sqlState?: string };
    const { errno } = ((e as Partial<AggregateError>).errors?.at(-1) ?? e) as { errno?: unknown };
    if (code === "PROTOCOL_SEQUENCE_TIMEOUT" && this.readTimeout != null) {
      this.connected = false;
      this.connection?.connection?.stream?.destroy?.(e);
      const error = new Mysql2Error.TimeoutError(
        `Timeout waiting for a response from the last query. (waited ${this.readTimeout} seconds)`,
      );
      error.cause = e;
      throw error;
    }
    let errorNumber: number | undefined;
    let message = e.message;
    const clientError = clientSideError(e, code);
    if (clientError !== null) [errorNumber, message] = clientError;
    else if (typeof errno === "number" && errno > 0) {
      errorNumber = errno;
    } else if (typeof code === "string" && Object.hasOwn(errnos, code)) {
      errorNumber = errnos[code];
    } else if (/add new command when connection is in closed state/i.test(e.message)) {
      errorNumber = CR_SERVER_GONE_ERROR;
    }
    if (errorNumber === undefined) throw e;
    if (errorNumber === CR_SERVER_GONE_ERROR || errorNumber === CR_SERVER_LOST) {
      this.connected = false;
    }
    const { hostname, address, port } = e as { hostname?: string; address?: string; port?: number };
    if (errorNumber === CR_CONN_HOST_ERROR && config?.socketPath != null && port === undefined) {
      errorNumber = CR_CONNECTION_ERROR;
    }
    const target =
      errorNumber === CR_CONNECTION_ERROR
        ? (config?.socketPath ?? address)
        : (hostname ?? address ?? config?.host);
    if (clientError === null && errorNumber !== errno) {
      message = CLIENT_ERRORS[errorNumber]
        .replace(/%-\.(\d+)s/, (_, length) =>
          String(target ?? "localhost").slice(0, Number(length)),
        )
        .replace(
          "%d",
          String(typeof errno === "number" ? (GAI_ERRNOS[errno] ?? Math.abs(errno)) : 0),
        );
      if (errorNumber === CR_CONN_HOST_ERROR) errorNumber = CR_CONNECTION_ERROR;
    }
    const error = Mysql2Error.newWithArgs(
      message,
      this.mysqlGetServerVersion(),
      errorNumber,
      sqlState ?? "HY000",
    );
    error.cause = e;
    throw error;
  }

  setServerOption(value: number): Promise<boolean> {
    return new Promise<boolean>((resolve, reject) => {
      this.connection.connection!.addCommand({
        onResult: reject,
        execute(packet: Packet | undefined, connection: Protocol): boolean {
          if (packet === undefined) {
            const buffer = Buffer.from([3, 0, 0, 0, COM_SET_OPTION, value, 0]);
            connection._resetSequenceId();
            connection.writePacket({
              buffer,
              length: () => buffer.length,
              writeHeader: (sequenceId: number) => buffer.writeUInt8(sequenceId, 3),
            });
            return false;
          }
          resolve(!packet.isError());
          return true;
        },
      });
    }).catch((e: unknown) => this.raiseMysql2Error(e));
  }
}

Mysql2.Client = Client;

export { Mysql2 };
