import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { createHash, createPrivateKey, X509Certificate } from "node:crypto";
import {
  checkServerIdentity,
  type ConnectionOptions,
  createSecureContext,
  getCACertificates,
  type PeerCertificate,
  type SecureVersion,
  type SecureContextOptions,
  type TLSSocket,
} from "node:tls";
import pg from "pg";
import { ConnectionBad, Error as PGError, lookupErrorClass, UnableToSend } from "../exceptions.js";
import { Result } from "../result.js";
import type { Connection } from "../connection.js";
import type { TypeMap } from "../type-map.js";
import { Constants } from "../pg.js";

export type Protocol = pg.Connection & {
  ssl?: ConnectionOptions | false;
  sslNegotiation?: string;
  attachListeners?(stream: Protocol["stream"]): void;
  connect(portOrPath: string | number, host?: string): void;
  cancel(processID: number, secretKey: number): void;
  parse(query: object): void;
  bind(config: object): void;
  describe(msg: object): void;
  execute(config: object): void;
  sendCopyFromChunk(chunk: Buffer): void;
  endCopyFrom(): void;
  sendCopyFail(msg: string): void;
};

type NativeResult = pg.QueryResult & {
  addFields(fields: pg.FieldDef[]): void;
  addRow(row: unknown[]): void;
  parseRow(rowData: unknown[]): unknown[];
  addCommandComplete(msg: object): void;
};
type NativeResultClass = new (rowMode: string, types: unknown) => NativeResult;
export type Client = Omit<pg.Client, "connection"> & {
  connection?: Protocol;
  processID?: number | null;
  secretKey?: number | null;
  enableChannelBinding?: boolean;
  _activeQuery?: unknown;
  _ending?: boolean;
  _ended?: boolean;
  _queryable?: boolean;
  _connectionError?: boolean;
};
export type Notification = pg.Notification;

type QueryConfig = string | Record<string, unknown> | null;

export function newClient(
  connParams: Record<string, unknown>,
  whichhost = 0,
  useSsl = _sslTries(connParams, whichhost)[0],
): Client {
  return new pg.Client(_clientConfig(connParams, whichhost, useSsl)) as Client;
}

/** @noRailsEquivalent PERMANENT */
export function _sslTries(connParams: Record<string, unknown>, whichhost: number): boolean[] {
  const { sslmode } = connParams;
  const { host, hostaddr } = _connhost(connParams)[whichhost];
  if (sslmode === "disable" || (hostaddr === "" && host.startsWith("/"))) return [false];
  if (sslmode != null && sslmode !== "prefer" && sslmode !== "allow") return [true];
  return sslmode === "allow" ? [false, true] : [true, false];
}

/** @noRailsEquivalent PERMANENT */
export function _connectOptions2(connParams: Record<string, unknown>): string | null {
  const { channelBinding, host, hostaddr, port, sslmode, sslcertmode, sslrootcert } = connParams;
  const { sslnegotiation, sslMinProtocolVersion, sslMaxProtocolVersion } = connParams;
  const { requireAuth, targetSessionAttrs, loadBalanceHosts } = connParams;
  const count = (value: unknown): number =>
    value == null || value === "" ? 0 : String(value).split(",").length;
  const nconnhost = count(hostaddr) || count(host) || 1;
  if (count(host) > 0 && count(host) !== nconnhost)
    return `could not match ${count(host)} host names to ${nconnhost} hostaddr values\n`;
  if (count(port) > 1 && count(port) !== nconnhost)
    return `could not match ${count(port)} port numbers to ${nconnhost} hosts\n`;
  const invalidRequireAuth = _requireAuthMethods(requireAuth).error;
  if (invalidRequireAuth !== null) return invalidRequireAuth;
  if (channelBinding != null && !CHANNEL_BINDINGS.includes(String(channelBinding)))
    return `invalid channel_binding value: "${channelBinding}"\n`;
  if (sslmode != null && !SSLMODES.includes(String(sslmode)))
    return `invalid sslmode value: "${sslmode}"\n`;
  if (sslnegotiation != null && !SSLNEGOTIATIONS.includes(String(sslnegotiation)))
    return `invalid sslnegotiation value: "${sslnegotiation}"\n`;
  if (sslnegotiation === "direct" && !/^(require|verify-)/.test(String(sslmode)))
    return (
      `weak sslmode "${sslmode}" may not be used with sslnegotiation=direct ` +
      '(use "require", "verify-ca", or "verify-full")\n'
    );
  if (sslrootcert === "system" && sslmode !== "verify-full")
    return `weak sslmode "${sslmode}" may not be used with sslrootcert=system (use "verify-full")\n`;
  const min = _sslProtocolVersion(sslMinProtocolVersion);
  if (min === undefined)
    return `invalid "ssl_min_protocol_version" value: "${sslMinProtocolVersion}"\n`;
  const max = _sslProtocolVersion(sslMaxProtocolVersion);
  if (max === undefined)
    return `invalid "ssl_max_protocol_version" value: "${sslMaxProtocolVersion}"\n`;
  if (min !== null && max !== null && min > max) return "invalid SSL protocol version range\n";
  if (sslcertmode != null && !SSLCERTMODES.includes(String(sslcertmode)))
    return `invalid sslcertmode value: "${sslcertmode}"\n`;
  if (targetSessionAttrs != null && !SESSION_ATTRS.includes(String(targetSessionAttrs)))
    return `invalid target_session_attrs value: "${targetSessionAttrs}"\n`;
  if (loadBalanceHosts != null && !["disable", "random"].includes(String(loadBalanceHosts)))
    return `invalid load_balance_hosts value: "${loadBalanceHosts}"\n`;
  return null;
}

const CHANNEL_BINDINGS = ["disable", "prefer", "require"];
const SSLMODES = ["disable", "allow", "prefer", "require", "verify-ca", "verify-full"];
const CERTIFICATE_BLOCK = /-----BEGIN (?:X509 |TRUSTED )?CERTIFICATE-----/;
const SSLCERTMODES = ["disable", "allow", "require"];
const SSLNEGOTIATIONS = ["postgres", "direct"];
const SESSION_ATTRS = ["any", "read-write", "read-only", "primary", "standby", "prefer-standby"];
const SSL_PROTOCOL_VERSIONS: SecureVersion[] = ["TLSv1", "TLSv1.1", "TLSv1.2", "TLSv1.3"];
const AUTH_METHODS = ["password", "md5", "gss", "sspi", "scram-sha-256", "oauth", "none"];

function _sslProtocolVersion(value: unknown): SecureVersion | null | undefined {
  if (value == null || value === "") return null;
  return SSL_PROTOCOL_VERSIONS.find((v) => v.toLowerCase() === String(value).toLowerCase());
}

function _requireAuthMethods(requireAuth: unknown): { allowed: string[]; error: string | null } {
  if (requireAuth == null) return { allowed: AUTH_METHODS, error: null };
  if (requireAuth === "") return { allowed: ["none"], error: null };
  const parts = String(requireAuth).split(",");
  const isNegated = parts[0].startsWith("!");
  const methods: string[] = [];
  const invalid = (error: string) => ({ allowed: [], error: `${error}\n` });
  for (const part of parts) {
    const method = part.replace(/^!/, "");
    if (part.startsWith("!") && !isNegated)
      return invalid(
        `negative require_auth method "${part}" cannot be mixed with non-negative methods`,
      );
    if (!part.startsWith("!") && isNegated)
      return invalid(`require_auth method "${part}" cannot be mixed with negative methods`);
    if (!AUTH_METHODS.includes(method)) return invalid(`invalid require_auth value: "${method}"`);
    if (methods.includes(method))
      return invalid(`require_auth method "${part}" is specified more than once`);
    methods.push(method);
  }
  return {
    allowed: isNegated ? AUTH_METHODS.filter((method) => !methods.includes(method)) : methods,
    error: null,
  };
}

function _inetAton(cp: string): string | null {
  const parts = cp.split(".");
  if (parts.length > 4 || !parts.every((part) => /^(0x[\da-f]+|0[0-7]*|[1-9]\d*)$/i.test(part)))
    return null;
  const values = parts.map((part) => (/^0\d/.test(part) ? Number.parseInt(part, 8) : Number(part)));
  const last = values.pop()!;
  if (values.some((value) => value > 0xff) || last >= 256 ** (4 - values.length)) return null;
  const rest = [24, 16, 8, 0]
    .slice(values.length)
    .map((bits) => Math.floor(last / 2 ** bits) % 256);
  return [...values, ...rest].join(".");
}

function _strerror(error: unknown): string {
  const { code, message } = error as { code?: string; message: string };
  return code != null && Object.hasOwn(Errno, code)
    ? new Errno[code as keyof typeof Errno]().message
    : message;
}

type SecureOptions = ConnectionOptions & { isCertSent?: boolean };

async function _initializeSsl(connParams: Record<string, unknown>): Promise<SecureOptions> {
  let homedir: string | null = null;
  try {
    homedir = Dir.home();
  } catch (error) {
    if (!(error instanceof ArgumentError)) throw error;
  }
  const filename = (value: unknown, name: string): string => {
    if (value != null && value !== "") return String(value);
    return homedir === null ? "" : `${homedir}/.postgresql/${name}`;
  };
  const reason = (error: unknown): string =>
    (error as { reason?: string }).reason ?? _strerror(error);
  const options: SecureContextOptions = {
    minVersion: _sslProtocolVersion(connParams.sslMinProtocolVersion) ?? "TLSv1",
    maxVersion: _sslProtocolVersion(connParams.sslMaxProtocolVersion) ?? "TLSv1.3",
  };

  const rootcert = filename(connParams.sslrootcert, "root.crt");
  if (rootcert === "system") {
    options.ca = getCACertificates("system");
  } else if (await File.isExistAsync(rootcert)) {
    const ca = await File.readAsync(rootcert).catch((error: unknown) => {
      throw new Error(`could not read root certificate file "${rootcert}": ${reason(error)}`, {
        cause: error,
      });
    });
    if (!CERTIFICATE_BLOCK.test(ca))
      throw new Error(
        `could not read root certificate file "${rootcert}": no certificate or crl found`,
      );
    for (const block of ca.split(/(?=-----BEGIN )/)) {
      if (!CERTIFICATE_BLOCK.test(block)) continue;
      try {
        new X509Certificate(block);
      } catch (error) {
        throw new Error(`could not read root certificate file "${rootcert}": ${reason(error)}`, {
          cause: error,
        });
      }
    }
    options.ca = ca;
    const crl = await _loadCrl(connParams, homedir);
    if (crl !== null) {
      if (crl.length === 0) throw new Error("SSL error: certificate verify failed");
      options.crl = crl;
    }
  } else if (String(connParams.sslmode).startsWith("verify")) {
    throw new Error(
      (rootcert === ""
        ? "could not get home directory to locate root certificate file\n"
        : `root certificate file "${rootcert}" does not exist\n`) +
        "Either provide the file, use the system's trusted roots with sslrootcert=system, " +
        "or change sslmode to disable server certificate verification.",
    );
  }

  const cert = filename(connParams.sslcert, "postgresql.crt");
  const isCertPresent =
    connParams.sslcertmode !== "disable" &&
    cert !== "" &&
    (await File.statAsync(cert).then(
      () => true,
      (error: unknown) => {
        if (["ENOENT", "ENOTDIR"].includes(String((error as { code?: string }).code))) return false;
        throw new Error(`could not open certificate file "${cert}": ${reason(error)}`, {
          cause: error,
        });
      },
    ));
  if (isCertPresent) {
    try {
      options.cert = await File.readAsync(cert);
      createSecureContext(options);
    } catch (error) {
      throw new Error(`could not read certificate file "${cert}": ${reason(error)}`, {
        cause: error,
      });
    }
    const key = filename(connParams.sslkey, "postgresql.key");
    if (key === "")
      throw new Error('certificate does not match private key file "": no private key assigned');
    const buf = await File.statAsync(key).catch((error: unknown) => {
      throw new Error(
        (error as { code?: string }).code === "ENOENT"
          ? `certificate present, but not private key file "${key}"`
          : `could not stat private key file "${key}": ${reason(error)}`,
        { cause: error },
      );
    });
    if (!buf.isFile()) throw new Error(`private key file "${key}" is not a regular file`);
    if (!File.ALT_SEPARATOR && (buf.mode & (buf.uid === 0 ? 0o037 : 0o077)) !== 0)
      throw new Error(
        `private key file "${key}" has group or world access; file must have permissions ` +
          "u=rw (0600) or less if owned by the current user, or permissions u=rw,g=r (0640) " +
          "or less if owned by root",
      );
    try {
      options.key = await File.readAsync(key);
      if (connParams.sslpassword != null) options.passphrase = String(connParams.sslpassword);
      createSecureContext(options);
    } catch (error) {
      throw new Error(`could not load private key file "${key}": ${reason(error)}`, {
        cause: error,
      });
    }
    const pkey = createPrivateKey({ key: options.key, passphrase: options.passphrase });
    if (!new X509Certificate(options.cert).checkPrivateKey(pkey))
      throw new Error(
        `certificate does not match private key file "${key}": no certificate assigned`,
      );
  }

  return {
    secureContext: createSecureContext(options),
    isCertSent: isCertPresent,
    ...(options.ca === undefined ? {} : { rejectUnauthorized: true }),
  };
}

async function _loadCrl(
  connParams: Record<string, unknown>,
  homedir: string | null,
): Promise<string[] | null> {
  const { sslcrl, sslcrldir } = connParams;
  const dname = sslcrldir == null ? "" : String(sslcrldir);
  let fname = sslcrl == null ? "" : String(sslcrl);
  if (fname === "" && dname === "" && homedir !== null) fname = `${homedir}/.postgresql/root.crl`;
  if (fname === "" && dname === "") return null;
  const read = async (path: string): Promise<string[]> => {
    const pem = await File.readAsync(path).catch(() => "");
    const blocks = pem.match(/-----BEGIN ([A-Z0-9 ]+)-----[^]*?-----END \1-----/g) ?? [];
    for (const block of blocks) {
      try {
        createSecureContext(CERTIFICATE_BLOCK.test(block) ? { ca: block } : { crl: block });
      } catch {
        return [];
      }
    }
    return blocks;
  };
  const blocks: string[] = [];
  if (fname !== "") {
    blocks.push(...(await read(fname)));
    if (blocks.length === 0) return null;
  }
  if (dname !== "") {
    const entries = await Dir.childrenAsync(dname).catch(() => []);
    for (const entry of entries.sort()) {
      const hash = /^([\da-f]{8})\.r\d+$/.exec(entry)?.[1];
      if (hash === undefined) continue;
      const found = await read(`${dname}/${entry}`);
      blocks.push(...found.filter((block) => _crlIssuerHash(block) === hash));
    }
  }
  return blocks.filter((block) => block.startsWith("-----BEGIN X509 CRL-----"));
}

function _crlIssuerHash(pem: string): string | null {
  if (!pem.startsWith("-----BEGIN X509 CRL-----")) return null;
  const children = (der: Uint8Array): { tag: number; der: Uint8Array; value: Uint8Array }[] => {
    const nodes = [];
    for (let at = 0; at < der.length;) {
      let start = at + 2;
      let length = der[at + 1];
      if (length > 0x7f) {
        start += length & 0x7f;
        length = der.subarray(at + 2, start).reduce((n, byte) => n * 256 + byte, 0);
      }
      nodes.push({
        tag: der[at],
        der: der.subarray(at, start + length),
        value: der.subarray(start, start + length),
      });
      at = start + length;
    }
    return nodes;
  };
  const encode = (tag: number, value: Uint8Array): Uint8Array => {
    const octets: number[] = [];
    for (let n = value.length; n > 0; n = Math.floor(n / 256)) octets.unshift(n % 256);
    const length = value.length > 0x7f ? [0x80 | octets.length, ...octets] : [value.length];
    return Buffer.concat([Uint8Array.of(tag, ...length), value]);
  };
  const text = (tag: number, value: Uint8Array): string | null => {
    const bytes = Buffer.from(value);
    if (tag === 0x0c) return bytes.toString("utf8");
    if ([0x13, 0x14, 0x16, 0x1a].includes(tag)) return bytes.toString("latin1");
    if (tag === 0x1e) return bytes.swap16().toString("utf16le");
    if (tag !== 0x1c) return null;
    const points = Array.from({ length: bytes.length / 4 }, (_, i) => bytes.readUInt32BE(i * 4));
    return String.fromCodePoint(...points);
  };
  const der = Buffer.from(pem.replace(/-----[^-]+-----|\s/g, ""), "base64");
  const tbsCertList = children(children(children(der)[0].value)[0].value);
  const issuer = tbsCertList[tbsCertList[0].tag === 0x02 ? 2 : 1];
  const canonical = children(issuer.value).map((rdn) => {
    const attributes = children(rdn.value).map((attribute) => {
      const [type, { tag, der: raw, value }] = children(attribute.value);
      const string = text(tag, value)
        ?.replace(/^[\t-\r ]+|[\t-\r ]+$/g, "")
        .replace(/[\t-\r ]+/g, " ")
        .replace(/[A-Z]/g, (c) => c.toLowerCase());
      const encoded = string === undefined ? raw : encode(0x0c, Buffer.from(string));
      return encode(0x30, Buffer.concat([type.der, encoded]));
    });
    return encode(0x31, Buffer.concat(attributes.sort(Buffer.compare)));
  });
  return createHash("sha1")
    .update(Buffer.concat(canonical))
    .digest()
    .readUInt32LE()
    .toString(16)
    .padStart(8, "0");
}

function _refuse(connection: Protocol, error: unknown): void {
  connection.emit("error", error);
  connection.stream.destroy();
}

function _requireAuth(
  client: Client,
  connection: Protocol,
  requireAuth: unknown,
  allowed: string[],
): void {
  let isFinished = false;
  const fail = (reason: string): void =>
    _refuse(
      connection,
      new Error(`authentication method requirement "${requireAuth}" failed: ${reason}`),
    );
  connection.on("authenticationCleartextPassword", () => {
    isFinished = true;
    if (!allowed.includes("password")) fail("server requested a cleartext password");
  });
  connection.on("authenticationMD5Password", () => {
    isFinished = true;
    if (!allowed.includes("md5")) fail("server requested a hashed password");
  });
  connection.on("authenticationSASL", ({ mechanisms }: { mechanisms: string[] }) => {
    const isPlus = client.enableChannelBinding && mechanisms.includes("SCRAM-SHA-256-PLUS");
    const mechanism = isPlus
      ? "SCRAM-SHA-256-PLUS"
      : (mechanisms.find((name) => name === "SCRAM-SHA-256") ?? "OAUTHBEARER");
    if (!allowed.includes("scram-sha-256") && !allowed.includes("oauth"))
      fail("server requested SASL authentication");
    else if (!allowed.includes(mechanism === "OAUTHBEARER" ? "oauth" : "scram-sha-256"))
      fail(`server requested ${mechanism} authentication`);
  });
  connection.on("authenticationSASLFinal", () => (isFinished = true));
  connection.on("authenticationOk", () => {
    if (!isFinished && !allowed.includes("none")) fail("server did not complete authentication");
  });
}

function _unsupportedAuthentication(code: number, requireAuth: unknown, allowed: string[]): string {
  const [method, name] =
    code === 7
      ? ["gss", "GSSAPI authentication"]
      : code === 9
        ? ["sspi", "SSPI authentication"]
        : ["", "an unknown authentication type"];
  return requireAuth == null || allowed.includes(method)
    ? `authentication method ${code} not supported`
    : `authentication method requirement "${requireAuth}" failed: server requested ${name}`;
}

/** @noRailsEquivalent PERMANENT */
const NEW_SESSION_TICKET_BYTES = 25;

/** @noRailsEquivalent PERMANENT */
function _recordOverhead(stream: Partial<TLSSocket>): number {
  const cipher = stream.getCipher?.()?.standardName ?? "";
  if (stream.getProtocol?.() === "TLSv1.3") return cipher.endsWith("_CCM_8_SHA256") ? 14 : 22;
  if (cipher.includes("CHACHA20")) return 21;
  return cipher.includes("_GCM_") ? 29 : Infinity;
}

async function _checkTargetSessionAttrs(
  client: Client,
  targetServerType: string,
  parameterStatuses: Record<string, string>,
  isSecured: boolean,
  isCloseNotified: () => boolean,
): Promise<string | null> {
  const show = async (query: string, command = query): Promise<boolean> => {
    const { rows } = await client
      .query({ text: query, rowMode: "array" })
      .catch((error: unknown) => {
        const isLost = !(error instanceof pg.DatabaseError);
        const reason = _connectFailureReason(error, {
          isConnected: true,
          isHandshake: false,
          isSecured,
          isCloseNotified: isCloseNotified(),
          isUnverified: false,
          isSocket: false,
        });
        throw new Error(isLost ? reason : `${reason}"${command}" failed\n`, { cause: error });
      });
    if (rows.length !== 1) throw new Error(`"${command}" failed\n`);
    return /^(t|on)/.test(String((rows[0] as unknown[])[0]));
  };
  const { in_hot_standby: inHotStandby, default_transaction_read_only: readOnly } =
    parameterStatuses;
  if (targetServerType === "read-write" || targetServerType === "read-only") {
    const isReadOnly =
      readOnly === undefined || inHotStandby === undefined
        ? await show("SHOW transaction_read_only")
        : readOnly === "on" || inHotStandby === "on";
    if (targetServerType === "read-write") return isReadOnly ? "session is read-only\n" : null;
    return isReadOnly ? null : "session is not read-only\n";
  }
  if (targetServerType === "any") return null;
  const isInRecovery =
    inHotStandby === undefined && Number.parseInt(parameterStatuses.server_version ?? "0", 10) >= 9
      ? await show("SELECT pg_catalog.pg_is_in_recovery()", "SELECT pg_is_in_recovery()")
      : inHotStandby === "on";
  if (targetServerType === "primary")
    return isInRecovery ? "server is in hot standby mode\n" : null;
  return isInRecovery ? null : "server is not in hot standby mode\n";
}

function _requireClientCert(connection: Protocol): void {
  connection.on("authenticationOk", () => {
    const stream = connection.stream as Partial<TLSSocket>;
    const isRequested = (stream.getSharedSigalgs?.().length ?? 0) > 0;
    const isSent = (connection.ssl as SecureOptions | undefined)?.isCertSent === true;
    if (isRequested && isSent) return;
    _refuse(
      connection,
      new Error(
        isRequested
          ? "server accepted connection without a valid SSL certificate"
          : "server did not request an SSL certificate",
      ),
    );
  });
}

function _requireChannelBinding(client: Client, connection: Protocol): void {
  let isBound = false;
  const refuse = (message: string): void => _refuse(connection, new Error(message));
  for (const event of ["authenticationCleartextPassword", "authenticationMD5Password"]) {
    connection.on(event, () =>
      refuse("channel binding required but not supported by server's authentication request"),
    );
  }
  connection.on("authenticationSASL", ({ mechanisms }: { mechanisms: string[] }) => {
    if (!client.ssl) refuse("channel binding required, but SSL not in use");
    else if (client.enableChannelBinding !== true || !mechanisms.includes("SCRAM-SHA-256-PLUS"))
      refuse(
        "channel binding is required, but server did not offer an authentication method " +
          "that supports channel binding",
      );
  });
  connection.on("authenticationSASLFinal", () => (isBound = true));
  connection.on("authenticationOk", () => {
    if (!isBound)
      refuse("channel binding required, but server authenticated client without channel binding");
  });
}

/** @noRailsEquivalent PERMANENT */
export function _hostIdentityInfo(
  client: Client,
  connParams: Record<string, unknown>,
  whichhost: number,
): string {
  const { hostaddr, ...ch } = _connhost(connParams)[whichhost];
  const host = ch.host !== "" ? ch.host : String(client.host);
  if (hostaddr === "" && host.startsWith("/"))
    return `connection to server on socket "${host}/.s.PGSQL.${client.port}" failed: `;
  const displayed = hostaddr !== "" ? hostaddr : host;
  const addr = (client.connection?.stream as { remoteAddress?: string } | undefined)?.remoteAddress;
  const resolved = hostaddr !== "" || addr == null || addr === displayed ? "" : ` (${addr})`;
  return `connection to server at "${displayed}"${resolved}, port ${client.port} failed: `;
}

function _verifyPeerNameMatchesCertificate(host: string, cert: PeerCertificate): Error | undefined {
  if (host === "") return new Error("host name must be specified for a verified SSL connection");
  if (checkServerIdentity(host, cert) === undefined) return undefined;
  const names = (cert.subjectaltname ?? `CN:${String(cert.subject?.CN)}`)
    .split(", ")
    .map((name) => name.replace(/^[^:]*:/, ""));
  const others = names.length - 1;
  const more = others === 0 ? "" : ` (and ${others} other name${others === 1 ? "" : "s"})`;
  return new Error(
    `server certificate for "${names[0]}"${more} does not match host name "${host}"`,
  );
}

function _connectFailureReason(
  error: unknown,
  state: {
    isConnected: boolean;
    isHandshake: boolean;
    isSecured: boolean;
    isCloseNotified: boolean;
    isUnverified: boolean;
    isSocket: boolean;
  },
): string {
  const { isConnected, isHandshake, isSecured, isCloseNotified, isUnverified, isSocket } = state;
  if (error instanceof pg.DatabaseError) return emptyResult(error).errorMessage();
  const { code, message, syscall } = error as { code?: string; message: string; syscall?: string };
  const closed =
    "server closed the connection unexpectedly\n" +
    "\tThis probably means the server terminated abnormally\n" +
    "\tbefore or while processing the request.\n";
  if (message === "The server does not support SSL connections")
    return "server does not support SSL, but SSL was required\n";
  const strerror = _strerror(error);
  if (!isConnected)
    return isSocket
      ? `${strerror}\n\tIs the server running locally and accepting connections on that socket?\n`
      : `${strerror}\n\tIs the server running on that host and accepting TCP/IP connections?\n`;
  if (isHandshake && code === "ECONNRESET")
    return syscall == null
      ? "SSL error: unexpected eof while reading\n"
      : `${closed}SSL SYSCALL error: ${strerror}\n`;
  if (isSecured && code === "ECONNRESET") return closed + closed;
  if (isSecured && message === "Connection terminated unexpectedly")
    return isCloseNotified
      ? "SSL connection has been closed unexpectedly\n"
      : "SSL error: unexpected eof while reading\n";
  if (message === "Connection terminated unexpectedly" || code === "ECONNRESET" || code === "EPIPE")
    return closed;
  if (isHandshake && code != null) {
    const reason = /:error:[\dA-F]+:[^:]*:[^:]*:([^:]+):/.exec(message)?.[1] ?? message;
    return `SSL error: ${isUnverified ? "certificate verify failed" : reason}\n`;
  }
  return `${strerror}\n`;
}

/** @noRailsEquivalent PERMANENT */
export async function _connect(
  client: Client,
  connParams: Record<string, unknown>,
  whichhost: number,
  useSsl: boolean,
  targetServerType: string,
): Promise<{
  error: unknown;
  message: string;
  isSslRetried: boolean;
  isSslRefused: boolean;
  isNextHostTried: boolean;
} | null> {
  const { connection } = client;
  const { channelBinding, requireAuth, requirepeer } = connParams;
  const { host, hostaddr, port } = _connhost(connParams)[whichhost];
  const isParsed = hostaddr === "" || hostaddr.includes(":") || _inetAton(hostaddr) !== null;
  const isInteger = port === "" || /^\s*[-+]?\d+\s*$/.test(port);
  const isPort = isInteger && (port === "" || (Number(port) >= 1 && Number(port) <= 65535));
  if (!isPort || !isParsed) {
    const message = !isInteger
      ? `invalid integer value "${port}" for connection option "port"\n`
      : !isPort
        ? `invalid port number: "${port}"\n`
        : `could not parse network address "${hostaddr}": Name or service not known\n`;
    return {
      error: new Error(message),
      message,
      isSslRetried: false,
      isSslRefused: false,
      isNextHostTried: isInteger,
    };
  }
  let sslError: unknown = null;
  let connected = false;
  let reply: string | null = null;
  let secured = false;
  let authenticated = false;
  const isSocket = hostaddr === "" && String(client.host).startsWith("/");
  const isDirect = useSsl && connParams.sslnegotiation === "direct";
  const { allowed } = _requireAuthMethods(requireAuth);
  const parameterStatuses: Record<string, string> = {};
  let identity = _hostIdentityInfo(client, connParams, whichhost);
  const refuse = (error: unknown): void => _refuse(connection!, error);
  const tcp = connection?.stream as Protocol["stream"] & { bytesRead: number };
  let handshakeBytesRead = 0;
  let recordOverhead = Infinity;
  const isCloseNotified = (): boolean => {
    if (!secured) return false;
    const { bytesRead } = connection!.stream as typeof tcp;
    return (tcp.bytesRead - handshakeBytesRead - bytesRead) % recordOverhead === 2;
  };
  connection?.once?.("connect", () => {
    connected = true;
    identity = _hostIdentityInfo(client, connParams, whichhost);
    if (isSocket && requirepeer != null && requirepeer !== "")
      return refuse(new Error("requirepeer parameter is not supported on this platform"));
    if (!isDirect) return;
    reply = "S";
    if (sslError !== null) refuse(sslError);
    else if (connection.sslNegotiation !== "direct")
      refuse(new Error("sslnegotiation=direct is not supported by this version of node-pg"));
  });
  const isAuthenticationRequest = (chunk: Uint8Array): boolean => {
    const beresp = String.fromCharCode(chunk[0]);
    if (!["R", "v", "E"].includes(beresp)) {
      refuse(new Error(`expected authentication request from server, but received ${beresp}`));
      return false;
    }
    if (beresp !== "R" || chunk.length < 9) return true;
    const areq = new DataView(chunk.buffer, chunk.byteOffset).getUint32(5);
    if ([0, 3, 5, 10].includes(areq)) return true;
    refuse(new Error(_unsupportedAuthentication(areq, requireAuth, allowed)));
    return false;
  };
  const attachListeners = connection?.attachListeners?.bind(connection);
  if (connection != null && attachListeners !== undefined) {
    connection.attachListeners = (stream) => {
      stream.once("data", (chunk: Uint8Array) => {
        if (!isAuthenticationRequest(chunk)) return;
        attachListeners(stream);
        stream.emit("data", chunk);
      });
    };
  }
  if (useSsl && !isDirect) {
    connection?.stream?.once?.("data", (chunk: Uint8Array) => {
      reply = String.fromCharCode(chunk[0]);
      if (reply === "E") refuse(new Error("server sent an error response during SSL exchange"));
      else if (reply !== "S" && reply !== "N")
        refuse(new Error(`received invalid response to SSL negotiation: ${reply}`));
      else if (reply === "S" && sslError !== null) refuse(sslError);
    });
  }
  connection?.once?.("sslconnect", () => {
    const stream = connection.stream as Partial<TLSSocket>;
    client.enableChannelBinding =
      channelBinding !== "disable" && typeof stream.getPeerCertificate === "function";
    connection.stream.on("session", () => {
      const ticket = stream.getTLSTicket?.();
      if (ticket != null && stream.getProtocol?.() === "TLSv1.3")
        handshakeBytesRead += NEW_SESSION_TICKET_BYTES + ticket.length;
    });
    connection.stream.once("secureConnect", () => {
      secured = true;
      handshakeBytesRead = tcp.bytesRead;
      recordOverhead = _recordOverhead(stream);
      if (isDirect && !stream.alpnProtocol)
        refuse(
          new Error(
            "direct SSL connection was established without ALPN protocol negotiation extension",
          ),
        );
    });
  });
  connection?.on?.(
    "parameterStatus",
    (message: { parameterName: string; parameterValue: string }) => {
      parameterStatuses[message.parameterName] = message.parameterValue;
    },
  );
  connection?.once?.("authenticationOk", () => (authenticated = true));
  if (requireAuth != null && connection != null)
    _requireAuth(client, connection, requireAuth, allowed);
  if (channelBinding === "require" && connection != null)
    _requireChannelBinding(client, connection);
  if (connParams.sslcertmode === "require" && connection != null) _requireClientCert(connection);
  try {
    if (useSsl && connection?.ssl) {
      await _initializeSsl(connParams).then(
        (options) => Object.assign(connection.ssl as ConnectionOptions, options),
        (error: unknown) => (sslError = error),
      );
      if (connection.stream.destroyed) throw new Error("Connection terminated");
    }
    await client.connect();
  } catch (error) {
    const isHandshake = (reply === "S" || reply === "N") && !secured;
    const isServerError = error instanceof pg.DatabaseError && !authenticated;
    const isStartingUp = isServerError && error.code === "57P03";
    const { authorizationError } = (connection?.stream ?? {}) as { authorizationError?: unknown };
    const min = connParams.sslMinProtocolVersion || "TLSv1";
    const max = connParams.sslMaxProtocolVersion || "TLSv1.3";
    const isUntranslated = (error as { syscall?: string } | null)?.syscall === "getaddrinfo";
    const gaiStrerror =
      (error as { code?: string } | null)?.code === "EAI_AGAIN"
        ? "Temporary failure in name resolution"
        : "Name or service not known";
    return {
      error,
      message: isUntranslated
        ? hostaddr !== ""
          ? `could not parse network address "${hostaddr}": ${gaiStrerror}\n`
          : `could not translate host name "${host}" to address: ${gaiStrerror}\n`
        : identity +
          _connectFailureReason(error, {
            isConnected: connected,
            isHandshake,
            isSecured: secured,
            isCloseNotified: isCloseNotified(),
            isUnverified: authorizationError != null,
            isSocket,
          }) +
          (isHandshake && SSL_VERSION_ERROR.test((error as Error).message)
            ? "This may indicate that the server does not support any SSL protocol version " +
              `between ${min} and ${max}.\n`
            : ""),
      isSslRetried: isHandshake || (isServerError && !isStartingUp),
      isSslRefused: isHandshake && reply === "N",
      isNextHostTried: !connected || isStartingUp,
    };
  }
  let error: unknown = null;
  const mismatch = await _checkTargetSessionAttrs(
    client,
    targetServerType,
    parameterStatuses,
    secured,
    isCloseNotified,
  ).catch((e: unknown) => {
    error = (e as Error).cause ?? null;
    return (e as Error).message;
  });
  if (mismatch === null) return null;
  connection!.end();
  return {
    error: error ?? new Error(mismatch),
    message: identity + mismatch,
    isSslRetried: false,
    isSslRefused: false,
    isNextHostTried: error === null || error instanceof pg.DatabaseError,
  };
}

const SSL_VERSION_ERROR =
  /alert protocol version|(unsupported|unknown) protocol|no protocols available|(wrong|bad protocol) version number|(unknown|unsupported|wrong) ssl version|version too (high|low)/i;

/** @noRailsEquivalent PERMANENT */
export function _loadBalance(connParams: Record<string, unknown>): Record<string, unknown> {
  const connhost = _connhost(connParams);
  for (let i = 1; i < connhost.length; i++) {
    const j = Math.floor(Math.random() * (i + 1));
    [connhost[i], connhost[j]] = [connhost[j], connhost[i]];
  }
  const list = (key: "host" | "hostaddr" | "port") => connhost.map((ch) => ch[key]).join(",");
  return { ...connParams, host: list("host"), hostaddr: list("hostaddr"), port: list("port") };
}

/** @noRailsEquivalent PERMANENT */
export function _connhost(
  connParams: Record<string, unknown>,
): { host: string; hostaddr: string; port: string }[] {
  const list = (value: unknown): string[] => (value == null ? [] : String(value).split(","));
  const hosts = list(connParams.host);
  const hostaddrs = list(connParams.hostaddr);
  const ports = list(connParams.port);
  const nhosts = Math.max(hosts.length, hostaddrs.length, 1);
  return Array.from({ length: nhosts }, (_, i) => ({
    host: hosts[i] ?? "",
    hostaddr: hostaddrs[i] ?? "",
    port: (ports.length == 1 ? ports[0] : ports[i]) ?? "",
  }));
}

export function submit(
  conn: Connection,
  config: QueryConfig | object,
): Promise<pg.QueryResult | pg.QueryResult[]> {
  try {
    return Promise.resolve(
      (conn.client.query as unknown as (config: unknown) => unknown)(config),
    ).catch((error: unknown) => {
      throw pgError(conn, error);
    }) as Promise<pg.QueryResult>;
  } catch (error) {
    return Promise.reject(pgError(conn, error));
  }
}

export async function execute(
  conn: Connection,
  text: string | null | undefined,
  params: unknown[] | null = null,
  name: string | null = null,
): Promise<Result> {
  const config =
    text === null && params == null
      ? null
      : {
          ...(name == null ? {} : { name }),
          text,
          ...(params == null ? {} : { values: params.map((v) => param(conn, v)) }),
          rowMode: "array",
          types: types(conn),
        };
  return result(await submit(conn, config));
}

export function emptyResult(
  error: ConstructorParameters<typeof Result>[1] = null,
  status: number | null = null,
): Result {
  return new Result({ command: "", rowCount: null, oid: 0, fields: [], rows: [] }, error, status);
}

export function listen(conn: Connection, client: Client): void {
  const connection = client.connection;
  if (typeof connection?.on === "function") {
    connection.on("readyForQuery", (message: { status?: string }) => {
      if (conn.client !== client) return;
      if (typeof message?.status === "string") conn.readyForQuery = message.status;
    });
    connection.on(
      "parameterStatus",
      (message: { parameterName: string; parameterValue: string }) => {
        if (conn.client !== client) return;
        conn.parameterStatuses[message.parameterName] = message.parameterValue;
        if (message.parameterName === "server_version") {
          const match = /^(\d+)(?:\.(\d+)(?:\.(\d+))?)?/.exec(message.parameterValue);
          const cnt = match == null ? 0 : match.slice(1).filter((part) => part != null).length;
          const [vmaj, vmin, vrev] = (match ?? []).slice(1).map(Number);
          if (cnt == 3) {
            conn.sversion = (100 * vmaj + vmin) * 100 + vrev;
          } else if (cnt == 2) {
            if (vmaj >= 10) conn.sversion = 100 * 100 * vmaj + vmin;
            else conn.sversion = (100 * vmaj + vmin) * 100;
          } else if (cnt == 1) {
            conn.sversion = 100 * 100 * vmaj;
          } else {
            conn.sversion = 0;
          }
        }
      },
    );
    connection.on("copyOutResponse", () => {
      (conn._submittable as { handleCopyOutResponse?(): void } | null)?.handleCopyOutResponse?.();
    });
    connection.on("copyDone", () => {
      conn._copyDone = true;
      for (const waiter of [...conn._resultWaiters]) waiter();
    });
    connection.on("errorMessage", () => {
      if (conn.client !== client) return;
      if (conn.readyForQuery === "T") conn.readyForQuery = "E";
    });
  }
}

function types(conn: Connection): { getTypeParser(oid: number, format?: string): unknown } {
  return {
    getTypeParser(oid: number, format?: string): unknown {
      const coder = format !== "binary" && conn.typeMapForResults._lookupOid(0, oid);
      if (coder) return (value: string) => coder.decode(value);
      return (value: unknown) => value;
    },
  };
}

type BinaryParam = { value?: unknown; format?: unknown };

function param(
  conn: Connection,
  value: unknown,
  typemap: TypeMap = conn.typeMapForQueries,
): unknown {
  const coder = typemap._lookupKlass(value);
  if (coder != null) return coder.encode(value);
  if (value instanceof Number) return value.valueOf();
  if (typeof value === "object" && value !== null && (value as BinaryParam).format === 1) {
    const bytes = (value as BinaryParam).value;
    if (bytes instanceof Uint8Array && Object.keys(value).length === 2) {
      return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }
  }
  return value;
}

export function pgError(conn: Connection, error: unknown, connectionBad?: ConnectionBad): unknown {
  if (
    !(error instanceof Error) ||
    error instanceof PGError ||
    error instanceof TypeError ||
    error instanceof RangeError ||
    error instanceof ReferenceError ||
    error instanceof SyntaxError
  ) {
    return error;
  }
  const { _ending, _ended, _queryable, _connectionError } = conn.client;
  let wrapped: PGError;
  if (connectionBad != null) {
    wrapped = connectionBad;
  } else if (error instanceof pg.DatabaseError) {
    wrapped = new (lookupErrorClass(error.code ?? null))(error.message, {
      connection: conn,
      result: emptyResult(error),
    });
  } else if (conn.bad) {
    wrapped = new ConnectionBad("no connection to the server\n", { connection: conn });
  } else if (_ending === true) {
    wrapped = new ConnectionBad("connection is closed", { connection: conn });
  } else if (_ended === true || _queryable === false || _connectionError === true) {
    wrapped = new ConnectionBad(`${error.message}\n`, { connection: conn });
  } else {
    wrapped = new UnableToSend(`${error.message}\n`, { connection: conn });
  }
  wrapped.cause = error;
  if (wrapped instanceof ConnectionBad || (error as { severity?: string }).severity === "FATAL") {
    conn.bad = true;
  }
  return wrapped;
}

function result(raw: pg.QueryResult | pg.QueryResult[]): Result {
  return new Result(Array.isArray(raw) ? raw[raw.length - 1] : raw);
}

/** @noRailsEquivalent PERMANENT */
export function _clientConfig(
  connParams: Record<string, unknown>,
  whichhost = 0,
  useSsl = _sslTries(connParams, whichhost)[0],
): pg.ClientConfig {
  const ch = _connhost(connParams)[whichhost];
  const seconds = (value: unknown): number | undefined =>
    value == null ? undefined : Number(value) * 1000;
  const sslmode = connParams.sslmode as string | undefined;
  const sni =
    String(connParams.sslsni ?? "1") === "1" && !/^[0-9.]*$/.test(ch.host) && !ch.host.includes(":")
      ? { servername: ch.host }
      : {};
  let ssl: pg.ClientConfig["ssl"];
  if (!useSsl) ssl = false;
  else if (sslmode === "verify-full") {
    ssl = {
      checkServerIdentity: (_host: string, cert: PeerCertificate) =>
        _verifyPeerNameMatchesCertificate(ch.host, cert),
      ...sni,
    };
  } else {
    ssl = {
      rejectUnauthorized: sslmode === "verify-ca",
      checkServerIdentity: () => undefined,
      ...sni,
    };
  }
  return {
    user: connParams.user as string | undefined,
    database: connParams.dbname as string | undefined,
    password: connParams.password as string | undefined,
    host:
      ch.hostaddr !== ""
        ? (_inetAton(ch.hostaddr) ?? ch.hostaddr)
        : ch.host !== ""
          ? ch.host
          : undefined,
    port: ch.port === "" ? undefined : Number(ch.port),
    options: connParams.options as string | undefined,
    client_encoding: connParams.clientEncoding as string | undefined,
    application_name: connParams.applicationName as string | undefined,
    fallback_application_name: connParams.fallbackApplicationName as string | undefined,
    keepAlive: connParams.keepalives == null ? undefined : String(connParams.keepalives) !== "0",
    keepAliveInitialDelayMillis: seconds(connParams.keepalivesIdle),
    ...(connParams.replication == null ? {} : { replication: connParams.replication }),
    ssl,
    sslnegotiation: useSsl && connParams.sslnegotiation === "direct" ? "direct" : "postgres",
  } as pg.ClientConfig;
}

export type ProtocolWrite = (connection: Protocol) => void;

export interface PgconnSubmittable {
  submitted: boolean;
  writes: ProtocolWrite[];
  submit(connection: Protocol): null;
}

export function dispatch(conn: Connection, write: ProtocolWrite, cmds: ("query" | "sync")[]): void {
  conn._cmdQueue.push(...cmds);
  const current = conn._submittable;
  if (current?.submitted || (current == null && cmds.length === 0)) {
    write(conn.client.connection!);
    return;
  }
  if (current != null) {
    current.writes.push(write);
    return;
  }
  const client = conn.client;
  let native = new (pg.Result as unknown as NativeResultClass)("array", types(conn));
  const deliver = (res: Result | null): void => {
    if (res != null) res._connection = conn;
    conn._results.push(res);
    for (const waiter of [...conn._resultWaiters]) waiter();
  };
  const pipelined = (): boolean => conn._pipelineStatus !== Constants.PQ_PIPELINE_OFF;
  const endCommand = (): void => {
    conn._chunkSize = 0;
    native = new (pg.Result as unknown as NativeResultClass)("array", types(conn));
    if (!pipelined()) return;
    conn._cmdQueue.shift();
    deliver(null);
    if (conn._cmdQueue.length === 0) release();
  };
  const reseat = (): void => {
    client._activeQuery = submittable;
    (client as { readyForQuery?: boolean }).readyForQuery = false;
  };
  const release = (): void => {
    if (conn._submittable !== submittable) return;
    conn._submittable = null;
    if (client._activeQuery !== submittable) return;
    client._activeQuery = null;
    (client as { readyForQuery?: boolean }).readyForQuery = true;
    (client as unknown as { _pulseQueryQueue(): void })._pulseQueryQueue();
  };
  const submittable = {
    submitted: false,
    writes: [] as ProtocolWrite[],
    submit(connection: Protocol): null {
      submittable.submitted = true;
      for (const write of submittable.writes) write(connection);
      submittable.writes = [];
      return null;
    },
    handleRowDescription(msg: { fields: pg.FieldDef[] }): void {
      native.addFields(msg.fields);
    },
    handleDataRow(msg: { fields: unknown[] }): void {
      native.addRow(native.parseRow(msg.fields));
      if (conn._chunkSize > 0 && native.rows.length === conn._chunkSize) {
        deliver(new Result({ ...native }, null, Constants.PGRES_TUPLES_CHUNK));
        native.rows = [];
      }
    },
    handleCommandComplete(msg: object): void {
      if (conn._chunkSize > 0 && native.rows.length > 0) {
        deliver(new Result({ ...native }, null, Constants.PGRES_TUPLES_CHUNK));
        native.rows = [];
      }
      native.addCommandComplete(msg);
      deliver(new Result({ ...native }));
      endCommand();
    },
    handleEmptyQuery(): void {
      deliver(new Result({ ...native }, null, Constants.PGRES_EMPTY_QUERY));
      endCommand();
    },
    handleCopyInResponse(): void {
      conn._copyIn = true;
      deliver(new Result({ ...native }, null, Constants.PGRES_COPY_IN));
    },
    handleCopyOutResponse(): void {
      conn._copyOut = true;
      conn._copyDone = false;
      deliver(new Result({ ...native }, null, Constants.PGRES_COPY_OUT));
    },
    handleCopyData(msg: { chunk: Uint8Array }): void {
      conn._copyOutData.push(msg.chunk);
      for (const waiter of [...conn._resultWaiters]) waiter();
    },
    handleParseComplete(): void {},
    handlePortalSuspended(): void {},
    handleError(error: unknown): void {
      if (!(error instanceof pg.DatabaseError)) {
        conn._sendError = pgError(conn, error);
        conn._cmdQueue.length = 0;
        if (conn._submittable === submittable) conn._submittable = null;
        for (const waiter of [...conn._resultWaiters]) waiter();
        return;
      }
      if (conn._copyOut) conn._copyDone = true;
      deliver(emptyResult(error));
      if (!pipelined()) {
        reseat();
        return;
      }
      conn._pipelineStatus = Constants.PQ_PIPELINE_ABORTED;
      endCommand();
      while (conn._cmdQueue[0] === "query") {
        deliver(
          new Result(
            { command: "", rowCount: null, oid: 0, fields: [], rows: [] },
            null,
            Constants.PGRES_PIPELINE_ABORTED,
          ),
        );
        endCommand();
      }
      if (conn._cmdQueue.length > 0) reseat();
    },
    handleReadyForQuery(): void {
      conn._cmdQueue.shift();
      if (pipelined()) {
        deliver(new Result({ ...native }, null, Constants.PGRES_PIPELINE_SYNC));
      } else {
        deliver(null);
      }
      if (conn._cmdQueue.length > 0) reseat();
      else if (conn._submittable === submittable) conn._submittable = null;
    },
  };
  submittable.writes.push(write);
  conn._submittable = submittable;
  submit(conn, submittable).catch((error: unknown) => {
    conn._sendError = error;
    conn._cmdQueue.length = 0;
    if (conn._submittable === submittable) conn._submittable = null;
    for (const waiter of [...conn._resultWaiters]) waiter();
  });
}

/** @noRailsEquivalent PERMANENT */
export function _getCopyData(conn: Connection, _async: unknown): Uint8Array | 0 | -1 {
  const buffer = conn._copyOutData.shift();
  if (buffer !== undefined) return buffer;
  if (!conn._copyDone) return 0;
  conn._copyOut = false;
  return -1;
}

export function bindValues(conn: Connection, params: unknown[], typemap: TypeMap): unknown[] {
  return params.map((v) => {
    const value = param(conn, v, typemap);
    return value == null || typeof value === "string" || value instanceof Uint8Array
      ? value
      : String(value);
  });
}
