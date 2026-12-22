import openid from "openid";
import http from "openid/http.js";
import {
  Rack,
  Request,
  Utils,
  type RackApp,
  type RackEnv,
  type RackResponse,
} from "@blazetrails/rack";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { getAsyncContext } from "@blazetrails/ruby-compat/async-context-adapter";
import { pack } from "@blazetrails/ruby-compat/array";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { CGI } from "@blazetrails/ruby-compat/cgi";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { IndexError } from "@blazetrails/ruby-compat/index-error";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { rbNilCheck } from "@blazetrails/ruby-compat/no-method-error";
import { rbInspect, rbObjAsString, rbProcCall } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import type { SimpleAuth } from "./openid/simple-auth.js";

/** @noRailsEquivalent PERMANENT */
export interface Store {
  saveAssociation(
    provider: unknown,
    type: string,
    handle: string,
    secret: string,
    expiryTimeInSeconds: number,
  ): void | Promise<void>;
  loadAssociation(handle: string): unknown | Promise<unknown>;
  removeAssociation(handle: string): boolean;
}

/** @noRailsEquivalent PERMANENT */
export class Memory implements Store {
  /** @internal */
  associations = new Map<string, unknown>();

  saveAssociation(
    provider: unknown,
    type: string,
    handle: string,
    secret: string,
    expiryTimeInSeconds: number,
  ): void {
    this.associations.set(handle, {
      provider,
      type,
      secret,
      expiresAt: Date.now() + expiryTimeInSeconds * 1000,
    });
  }

  loadAssociation(handle: string): unknown {
    const association = this.associations.get(handle) as
      { provider: unknown; type: string; secret: string; expiresAt: number } | undefined;
    if (association === undefined) return null;
    if (association.expiresAt <= Date.now()) {
      this.associations.delete(handle);
      return null;
    }
    return { provider: association.provider, type: association.type, secret: association.secret };
  }

  removeAssociation(handle: string): boolean {
    return this.associations.delete(handle);
  }
}

type Callback = (error: unknown, value?: unknown) => void;
type Provider = { version: string; endpoint: string };
type Hooks = {
  associate(provider: Provider, callback: Callback, strict?: boolean, algorithm?: string): void;
  saveAssociation(...args: [unknown, string, string, string, number, Callback]): void;
  loadAssociation(handle: string, callback: Callback): void;
  removeAssociation(handle: string): boolean;
};

const OPENID1_NS = "http://openid.net/signon/1.0";
const OPENID11_NS = "http://openid.net/signon/1.1";
const OPENID1_NAMESPACES = [OPENID1_NS, OPENID11_NS];
const OPENID2_NS = "http://specs.openid.net/auth/2.0";
const OPENID_NS = ":openid_namespace";
const NO_DEFAULT = ":no_default";

/** @noRailsEquivalent PERMANENT */
export class OpenIDError extends Error {}

/** @noRailsEquivalent PERMANENT */
export class ProtocolError extends OpenIDError {}

/** @noRailsEquivalent PERMANENT */
export class KVPostNetworkError extends OpenIDError {}

/** @noRailsEquivalent PERMANENT */
export class HTTPStatusError extends OpenIDError {}

/** @noRailsEquivalent PERMANENT */
export class InvalidOpenIDNamespace extends Error {}

/** @noRailsEquivalent PERMANENT */
export class KeyNotFound extends IndexError {}

/** @noRailsEquivalent PERMANENT */
export class ServerError extends OpenIDError {
  /** @noRailsEquivalent PERMANENT */
  errorText: string;
  /** @noRailsEquivalent PERMANENT */
  errorCode: string | null;
  /** @noRailsEquivalent PERMANENT */
  msg: Message;

  constructor(errorText: string, errorCode: string | null, msg: Message) {
    super(errorText);
    this.errorText = errorText;
    this.errorCode = errorCode;
    this.msg = msg;
  }

  /** @noRailsEquivalent PERMANENT */
  static fromMessage(msg: Message): ServerError {
    const errorText = msg.getArg(OPENID_NS, "error", "<no error message supplied>")!;
    const errorCode = msg.getArg(OPENID_NS, "error_code");
    return new this(errorText, errorCode, msg);
  }
}

/** @noRailsEquivalent PERMANENT */
export class Message {
  /** @noRailsEquivalent PERMANENT */
  args: Record<string, string> = {};
  /** @noRailsEquivalent PERMANENT */
  bareArgs: Record<string, string> = {};
  /** @noRailsEquivalent PERMANENT */
  implicit = false;
  /** @noRailsEquivalent PERMANENT */
  openidNsUri: string | null = null;

  /** @noRailsEquivalent PERMANENT */
  static fromPostArgs(args: Record<string, unknown>): Message {
    const m = new Message();
    const openidArgs: Record<string, string> = {};
    for (const [key, value] of Object.entries(args)) {
      if (Array.isArray(value)) {
        throw new ArgumentError(
          `Query dict must have one value for each key, not lists of values.  Query is ${rbInspect(args)}`,
        );
      }
      if (!key.startsWith("openid.")) {
        m.bareArgs[key] = value as string;
      } else {
        openidArgs[key.slice("openid.".length)] = value as string;
      }
    }
    m._fromOpenidArgs(openidArgs);
    return m;
  }

  /** @noRailsEquivalent PERMANENT */
  static fromOpenidArgs(openidArgs: Record<string, string>): Message {
    const m = new Message();
    m._fromOpenidArgs(openidArgs);
    return m;
  }

  /** @noRailsEquivalent PERMANENT */
  _fromOpenidArgs(openidArgs: Record<string, string>): void {
    for (const [key, value] of Object.entries(openidArgs)) {
      if (key === "ns") this.setOpenidNamespace(value, false);
      else this.args[key] = value;
    }
    if (this.getOpenidNamespace() == null) {
      this.setOpenidNamespace(OPENID1_NS, true);
    }
  }

  /** @noRailsEquivalent PERMANENT */
  toPostArgs(): Record<string, string> {
    const args = { ...this.bareArgs };
    if (!this.implicit) args["openid.ns"] = this.openidNsUri!;
    for (const [key, value] of Object.entries(this.args)) args[`openid.${key}`] = value;
    return args;
  }

  /** @noRailsEquivalent PERMANENT */
  static fromKvform(kvformString: string): Message {
    const pairs = kvformString.split("\n").filter((line) => line.includes(":"));
    return Message.fromOpenidArgs(
      Object.fromEntries(
        pairs.map((line) => {
          const [k, ...v] = line.split(":");
          return [k.trim(), v.join(":").trim()];
        }),
      ),
    );
  }

  /** @noRailsEquivalent PERMANENT */
  static fromHttpResponse(response: { body: unknown; code?: number }, serverUrl: string): Message {
    const msg = Message.fromKvform(String(response.body));
    switch (response.code) {
      case 200:
      case 206:
        return msg;
      case 400:
        throw ServerError.fromMessage(msg);
      default:
        throw new HTTPStatusError(`bad status code from server ${serverUrl}: ${response.code}`);
    }
  }

  /** @noRailsEquivalent PERMANENT */
  setOpenidNamespace(openidNsUri: string, implicit: boolean): void {
    if (![...OPENID1_NAMESPACES, OPENID2_NS].includes(openidNsUri)) {
      throw new InvalidOpenIDNamespace(`Invalid null namespace: ${openidNsUri}`);
    }
    this.implicit = implicit;
    this.openidNsUri = openidNsUri;
  }

  /** @noRailsEquivalent PERMANENT */
  getOpenidNamespace(): string | null {
    return this.openidNsUri;
  }

  /** @noRailsEquivalent PERMANENT */
  isOpenid1(): boolean {
    return OPENID1_NAMESPACES.includes(this.openidNsUri!);
  }

  /** @noRailsEquivalent PERMANENT */
  isKey(namespace: string, nsKey: string): boolean {
    if (namespace === OPENID_NS) namespace = this.openidNsUri!;
    return namespace === this.openidNsUri && Object.hasOwn(this.args, nsKey);
  }

  /** @noRailsEquivalent PERMANENT */
  getArg(namespace: string, key: string, defaultValue: string | null = null): string | null {
    if (namespace === OPENID_NS) namespace = this.openidNsUri!;
    if (this.isKey(namespace, key)) return this.args[key];
    if (defaultValue === NO_DEFAULT) {
      throw new KeyNotFound(`<${namespace}>${key} not in this message`);
    }
    return defaultValue;
  }
}

/** @noRailsEquivalent PERMANENT */
export async function makeKvPost(requestMessage: Message, serverUrl: string): Promise<Message> {
  const httpResponse = await new Promise<{ body: unknown; code?: number }>((resolve, reject) =>
    http.post(serverUrl, requestMessage.toPostArgs(), (body, _headers, code) =>
      code == null
        ? reject(
            new KVPostNetworkError(
              `Unable to contact OpenID server: ${body instanceof Error ? body.message : String(body)}`,
            ),
          )
        : resolve({ body, code }),
    ),
  );
  return Message.fromHttpResponse(httpResponse, serverUrl);
}

/** @noRailsEquivalent PERMANENT */
export function numToBinary(n: bigint): Uint8Array {
  let bits = n.toString(2);
  const prepend = 8 - (bits.length % 8);
  bits = "0".repeat(prepend) + bits;
  return pack([bits], "B*");
}

/** @noRailsEquivalent PERMANENT */
export function numToBase64(l: bigint): string {
  return Base64.strictEncode64(numToBinary(l));
}

/** @noRailsEquivalent PERMANENT */
export function fromBase64(s: string): Uint8Array {
  const withoutNewlines = s.replace(/[\r\n]+/g, "");
  if (!/^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(withoutNewlines)) {
    throw new ArgumentError(`Malformed input: ${rbInspect(s)}`);
  }
  return Base64.decode64(withoutNewlines);
}

/** @noRailsEquivalent PERMANENT */
export function binaryToNum(s: Uint8Array): bigint {
  return s.reduce((num, x) => (num << 8n) | BigInt(x), 0n);
}

/** @noRailsEquivalent PERMANENT */
export function base64ToNum(s: string): bigint {
  return binaryToNum(fromBase64(s));
}

/** @noRailsEquivalent PERMANENT */
export class DiffieHellman {
  /** @noRailsEquivalent PERMANENT */
  static DEFAULT_MOD =
    155172898181473697471232257763715539915724801966915404479707795314057629378541917580651227423698188993727816152646631438561595825688188889951272158842675419950341258706556549803580104870537681476726513255747040765857479291291572334510643245094715007229621094194349783925984760375594985848253359305585439638443n;
  /** @noRailsEquivalent PERMANENT */
  static DEFAULT_GEN = 2n;
  /** @noRailsEquivalent PERMANENT */
  modulus: bigint;
  /** @noRailsEquivalent PERMANENT */
  generator: bigint;
  /** @noRailsEquivalent PERMANENT */
  public!: bigint;
  /** @noRailsEquivalent PERMANENT */
  private!: bigint;

  /** @noRailsEquivalent PERMANENT */
  static fromDefaults(): DiffieHellman {
    return new DiffieHellman(DiffieHellman.DEFAULT_MOD, DiffieHellman.DEFAULT_GEN);
  }

  constructor(
    modulus: bigint | null = null,
    generator: bigint | null = null,
    priv: bigint | null = null,
  ) {
    this.modulus = modulus == null ? DiffieHellman.DEFAULT_MOD : modulus;
    this.generator = generator == null ? DiffieHellman.DEFAULT_GEN : generator;
    this.setPrivate(
      priv == null ? (BigInt(`0x${SecureRandom.hex(144)}`) % (this.modulus - 2n)) + 1n : priv,
    );
  }

  /** @noRailsEquivalent PERMANENT */
  getSharedSecret(composite: bigint): bigint {
    return DiffieHellman.powermod(composite, this.private, this.modulus);
  }

  /** @noRailsEquivalent PERMANENT */
  xorSecret(
    algorithm: { digest(text: Uint8Array): Uint8Array },
    composite: bigint,
    secret: Uint8Array,
  ): Uint8Array {
    const dhShared = this.getSharedSecret(composite);
    const packedDhShared = numToBinary(dhShared);
    const hashedDhShared = algorithm.digest(packedDhShared);
    return DiffieHellman.strxor(secret, hashedDhShared);
  }

  /** @noRailsEquivalent PERMANENT */
  isUsingDefaultValues(): boolean {
    return (
      this.generator === DiffieHellman.DEFAULT_GEN && this.modulus === DiffieHellman.DEFAULT_MOD
    );
  }

  /** @noRailsEquivalent PERMANENT */
  setPrivate(priv: bigint): void {
    this.private = priv;
    this.public = DiffieHellman.powermod(this.generator, this.private, this.modulus);
  }

  /** @noRailsEquivalent PERMANENT */
  static strxor(s: Uint8Array, t: Uint8Array): Uint8Array {
    if (s.length !== t.length) {
      throw new ArgumentError(
        `strxor: lengths don't match. Inputs were ${rbInspect(s)} and ${rbInspect(t)}`,
      );
    }
    return s.map((sb, i) => sb ^ t[i]);
  }

  /** @noRailsEquivalent PERMANENT */
  static powermod(x: bigint, n: bigint, q: bigint): bigint {
    let nP = n;
    let yP = 1n;
    let zP = x;
    while (nP !== 0n) {
      if ((nP & 1n) === 1n) {
        yP = (yP * zP) % q;
      }
      nP = nP >> 1n;
      zP = (zP * zP) % q;
    }
    return yP;
  }
}

/** @noRailsEquivalent PERMANENT */
export abstract class DiffieHellmanSession {
  /** @noRailsEquivalent PERMANENT */
  static sessionType: string;
  /** @noRailsEquivalent PERMANENT */
  static secretSize: number;
  /** @noRailsEquivalent PERMANENT */
  static allowedAssocTypes: string[];
  /** @noRailsEquivalent PERMANENT */
  static hashfunc: { digest(text: Uint8Array): Uint8Array };
  /** @noRailsEquivalent PERMANENT */
  dh: DiffieHellman;

  constructor(dh: DiffieHellman | null = null) {
    if (dh == null) {
      dh = DiffieHellman.fromDefaults();
    }
    this.dh = dh;
  }

  /** @noRailsEquivalent PERMANENT */
  getRequest(): Record<string, string> {
    const args: Record<string, string> = { dh_consumer_public: numToBase64(this.dh.public) };
    if (!this.dh.isUsingDefaultValues()) {
      args["dh_modulus"] = numToBase64(this.dh.modulus);
      args["dh_gen"] = numToBase64(this.dh.generator);
    }

    return args;
  }

  /** @noRailsEquivalent PERMANENT */
  extractSecret(response: Message): Uint8Array {
    const dhServerPublic64 = response.getArg(OPENID_NS, "dh_server_public", NO_DEFAULT)!;
    const encMacKey64 = response.getArg(OPENID_NS, "enc_mac_key", NO_DEFAULT)!;
    const dhServerPublic = base64ToNum(dhServerPublic64);
    const encMacKey = fromBase64(encMacKey64);
    return this.dh.xorSecret(
      (this.constructor as typeof DiffieHellmanSession).hashfunc,
      dhServerPublic,
      encMacKey,
    );
  }
}

/** @noRailsEquivalent PERMANENT */
export class DiffieHellmanSHA1Session extends DiffieHellmanSession {
  /** @noRailsEquivalent PERMANENT */
  static override sessionType = "DH-SHA1";
  /** @noRailsEquivalent PERMANENT */
  static override secretSize = 20;
  /** @noRailsEquivalent PERMANENT */
  static override allowedAssocTypes = ["HMAC-SHA1"];
  /** @noRailsEquivalent PERMANENT */
  static override hashfunc = Digest.SHA1;
}

/** @noRailsEquivalent PERMANENT */
export class DiffieHellmanSHA256Session extends DiffieHellmanSession {
  /** @noRailsEquivalent PERMANENT */
  static override sessionType = "DH-SHA256";
  /** @noRailsEquivalent PERMANENT */
  static override secretSize = 32;
  /** @noRailsEquivalent PERMANENT */
  static override allowedAssocTypes = ["HMAC-SHA256"];
  /** @noRailsEquivalent PERMANENT */
  static override hashfunc = Digest.SHA256;
}

/** @noRailsEquivalent PERMANENT */
export class NoEncryptionSession {
  /** @noRailsEquivalent PERMANENT */
  static sessionType = "no-encryption";
  /** @noRailsEquivalent PERMANENT */
  static allowedAssocTypes = ["HMAC-SHA1", "HMAC-SHA256"];

  /** @noRailsEquivalent PERMANENT */
  getRequest(): Record<string, string> {
    return {};
  }

  /** @noRailsEquivalent PERMANENT */
  extractSecret(response: Message): Uint8Array {
    const macKey64 = response.getArg(OPENID_NS, "mac_key", NO_DEFAULT)!;
    return fromBase64(macKey64);
  }
}

type AssocSession = DiffieHellmanSession | NoEncryptionSession;
type AssocSessionClass = typeof DiffieHellmanSession | typeof NoEncryptionSession;
type Association = { handle: string; secret: Uint8Array; expiresIn: number; assocType: string };

/** @noRailsEquivalent PERMANENT */
export class AssociationManager {
  /** @noRailsEquivalent PERMANENT */
  store: Store;
  /** @noRailsEquivalent PERMANENT */
  serverUrl: string;
  /** @noRailsEquivalent PERMANENT */
  compatibilityMode: boolean;

  /** @noRailsEquivalent PERMANENT */
  static createSession(sessionType: string): AssocSession {
    switch (sessionType) {
      case "no-encryption":
        return new NoEncryptionSession();
      case "DH-SHA1":
        return new DiffieHellmanSHA1Session();
      case "DH-SHA256":
        return new DiffieHellmanSHA256Session();
      default:
        throw new ArgumentError(`Unknown association session type: ${rbInspect(sessionType)}`);
    }
  }

  constructor(store: Store, serverUrl: string, compatibilityMode = false) {
    this.store = store;
    this.serverUrl = serverUrl;
    this.compatibilityMode = compatibilityMode;
  }

  /** @noRailsEquivalent PERMANENT */
  async requestAssociation(assocType: string, sessionType: string): Promise<Association> {
    const [assocSession, args] = this.createAssociateRequest(assocType, sessionType);
    const response = await makeKvPost(args, this.serverUrl);
    return this.extractAssociation(response, assocSession);
  }

  /** @noRailsEquivalent PERMANENT */
  createAssociateRequest(assocType: string, sessionType: string): [AssocSession, Message] {
    const assocSession = AssociationManager.createSession(sessionType);
    const args: Record<string, string> = {
      mode: "associate",
      assoc_type: assocType,
    };

    if (!this.compatibilityMode) {
      args["ns"] = OPENID2_NS;
    }

    const assocSessionType = (assocSession.constructor as AssocSessionClass).sessionType;
    if (!this.compatibilityMode || assocSessionType !== "no-encryption") {
      args["session_type"] = assocSessionType;
    }

    Object.assign(args, assocSession.getRequest());
    const message = Message.fromOpenidArgs(args);
    return [assocSession, message];
  }

  /** @noRailsEquivalent PERMANENT */
  getOpenid1SessionType(assocResponse: Message): string {
    let sessionType = assocResponse.getArg(OPENID_NS, "session_type");
    if (sessionType === "no-encryption") {
      warn(`WARNING: ${this.serverUrl} sent 'no-encryption'for OpenID 1.X`);
    } else if (sessionType === "" || sessionType == null) {
      sessionType = "no-encryption";
    }

    return sessionType;
  }

  /** @noRailsEquivalent PERMANENT */
  static extractExpiresIn(message: Message): number {
    const expiresInStr = message.getArg(OPENID_NS, "expires_in", NO_DEFAULT)!;
    if (!/^\d+$/.test(expiresInStr)) {
      throw new ProtocolError(`Invalid expires_in field: ${expiresInStr}`);
    }
    return Number.parseInt(expiresInStr, 10);
  }

  /** @noRailsEquivalent PERMANENT */
  extractAssociation(assocResponse: Message, assocSession: AssocSession): Association {
    const assocType = assocResponse.getArg(OPENID_NS, "assoc_type", NO_DEFAULT)!;
    const assocHandle = assocResponse.getArg(OPENID_NS, "assoc_handle", NO_DEFAULT)!;
    const expiresIn = AssociationManager.extractExpiresIn(assocResponse);

    let sessionType: string;
    if (assocResponse.isOpenid1()) {
      sessionType = this.getOpenid1SessionType(assocResponse);
    } else {
      sessionType = assocResponse.getArg(OPENID2_NS, "session_type", NO_DEFAULT)!;
    }

    let klass = assocSession.constructor as AssocSessionClass;
    if (klass.sessionType !== sessionType) {
      if (assocResponse.isOpenid1() && sessionType === "no-encryption") {
        assocSession = new NoEncryptionSession();
        klass = NoEncryptionSession;
      } else {
        throw new ProtocolError(
          `Session type mismatch. Expected ${klass.sessionType}, got ${sessionType}`,
        );
      }
    }

    if (!klass.allowedAssocTypes.includes(assocType)) {
      throw new ProtocolError(
        `Unsupported assoc_type for session ${klass.sessionType} returned: ${assocType}`,
      );
    }

    let secret: Uint8Array;
    try {
      secret = assocSession.extractSecret(assocResponse);
    } catch (why) {
      if (!(why instanceof KeyNotFound || why instanceof ArgumentError)) throw why;
      throw new ProtocolError(
        `Malformed response for ${klass.sessionType} session: ${why.message}`,
      );
    }

    return { handle: assocHandle, secret, expiresIn, assocType };
  }
}

/** @noRailsEquivalent PERMANENT */
const currentStore = getAsyncContext().create<Store>();
/** @noRailsEquivalent PERMANENT */
const npmHooks = openid as unknown as Hooks;
/** @noRailsEquivalent PERMANENT */
const { associate, saveAssociation, loadAssociation, removeAssociation } = npmHooks;

/** @noRailsEquivalent PERMANENT */
npmHooks.associate = (provider, callback, strict, algorithm = "DH-SHA256") => {
  const compatibilityMode = !provider.version.includes("2.0");
  if (compatibilityMode) algorithm = "DH-SHA1";
  const store = currentStore.getStore();
  if (store === undefined || algorithm.startsWith("no-encryption"))
    return associate(provider, callback, strict, algorithm);
  new AssociationManager(store, provider.endpoint, compatibilityMode)
    .requestAssociation(algorithm.replace("DH", "HMAC"), algorithm)
    .then(async (assoc) => {
      await store.saveAssociation(
        provider,
        assoc.assocType === "HMAC-SHA1" ? "sha1" : "sha256",
        assoc.handle,
        Base64.strictEncode64(assoc.secret),
        assoc.expiresIn,
      );
      callback(null, { assoc_handle: assoc.handle });
    })
    .catch((why: unknown) => {
      if (
        why instanceof ServerError &&
        why.errorCode === "unsupported-type" &&
        !why.msg.isOpenid1()
      ) {
        const fallback = algorithm === "DH-SHA1" ? "no-encryption-256" : "DH-SHA1";
        return npmHooks.associate(provider, callback, strict, fallback);
      }
      callback(why);
    });
};
/** @noRailsEquivalent PERMANENT */
npmHooks.saveAssociation = (provider, type, handle, secret, expiry, callback) => {
  const store = currentStore.getStore();
  if (store === undefined) return saveAssociation(provider, type, handle, secret, expiry, callback);
  Promise.resolve(store.saveAssociation(provider, type, handle, secret, expiry)).then(
    () => callback(null),
    (error: unknown) => callback(error),
  );
};
/** @noRailsEquivalent PERMANENT */
npmHooks.loadAssociation = (handle, callback) => {
  const store = currentStore.getStore();
  if (store === undefined) return loadAssociation(handle, callback);
  Promise.resolve(store.loadAssociation(handle)).then(
    (association) => callback(null, association),
    (error: unknown) => callback(error),
  );
};
/** @noRailsEquivalent PERMANENT */
npmHooks.removeAssociation = (handle) => {
  const store = currentStore.getStore();
  return store === undefined ? removeAssociation(handle) : store.removeAssociation(handle);
};

function isTimeout(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === "ECONNABORTED" || code === "ETIMEDOUT";
}

/** @noRailsEquivalent PERMANENT */
export abstract class Response {
  static STATUS: string;
  /** @noRailsEquivalent PERMANENT */
  endpoint: { claimedId: string | null; displayIdentifier: string | null } | null = null;

  /** @noRailsEquivalent PERMANENT */
  get status(): string {
    return (this.constructor as typeof Response).STATUS;
  }

  /** @noRailsEquivalent PERMANENT */
  get identityUrl(): string | null {
    return this.endpoint ? this.endpoint.claimedId : null;
  }

  /** @noRailsEquivalent PERMANENT */
  get displayIdentifier(): string | null {
    return this.endpoint ? this.endpoint.displayIdentifier : null;
  }
}

const SREG_NS_URIS = ["http://openid.net/extensions/sreg/1.1", "http://openid.net/sreg/1.0"];
const AX_NS_URI = "http://openid.net/srv/ax/1.0";
const NS_ALIASES: Record<string, string> = { [SREG_NS_URIS[0]]: "sreg", [AX_NS_URI]: "ax" };

/** @noRailsEquivalent PERMANENT */
export class SuccessResponse extends Response {
  static override STATUS = "success";
  /** @noRailsEquivalent PERMANENT */
  message: Record<string, unknown>;

  constructor(claimedIdentifier: string | null, message: Record<string, unknown>) {
    super();
    this.endpoint = {
      claimedId: claimedIdentifier,
      displayIdentifier: claimedIdentifier?.replace(/#[^]*$/, "") ?? null,
    };
    this.message = message;
  }

  /** @noRailsEquivalent PERMANENT */
  getAlias(nsUri: string): string | null {
    const prefix = "openid.ns.";
    for (const [key, value] of Object.entries(this.message)) {
      if (key.startsWith(prefix) && value === nsUri) return key.slice(prefix.length);
    }
    const nsAlias = Object.hasOwn(NS_ALIASES, nsUri) ? NS_ALIASES[nsUri] : null;
    return nsAlias != null &&
      this.message["openid.ns"] !== OPENID2_NS &&
      this.message[`${prefix}${nsAlias}`] == null
      ? nsAlias
      : null;
  }

  /** @noRailsEquivalent PERMANENT */
  getSignedNs(nsUri: string): Record<string, string> | null {
    const nsAlias = this.getAlias(nsUri);
    if (nsAlias == null) return {};
    const signedFields = String(this.message["openid.signed"] ?? "").split(",");
    const prefix = `openid.${nsAlias}.`;
    const msgArgs: [string, string][] = [];
    for (const [key, value] of Object.entries(this.message)) {
      if (!key.startsWith(prefix)) continue;
      if (!signedFields.includes(key.slice("openid.".length))) return null;
      msgArgs.push([key.slice(prefix.length), String(value)]);
    }
    return Object.fromEntries(msgArgs);
  }
}

/** @noRailsEquivalent PERMANENT */
export class NamespaceError extends ArgumentError {}

/** @noRailsEquivalent PERMANENT */
export class AXError extends ArgumentError {}

/** @noRailsEquivalent PERMANENT */
export class SRegResponse {
  /** @noRailsEquivalent PERMANENT */
  data: Record<string, string>;

  constructor(data: Record<string, string>) {
    this.data = data;
  }

  /** @noRailsEquivalent PERMANENT */
  static fromSuccessResponse(successResponse: SuccessResponse): SRegResponse | null {
    const nsUri = SREG_NS_URIS.find((ns) => successResponse.getAlias(ns) != null);
    if (nsUri == null && successResponse.message["openid.ns.sreg"] != null) {
      throw new NamespaceError("OpenID::SReg::NamespaceError");
    }
    const args = successResponse.getSignedNs(nsUri ?? SREG_NS_URIS[0]);
    return args == null ? null : new SRegResponse(args);
  }

  /** @noRailsEquivalent PERMANENT */
  get(fieldName: string): string | null {
    return Object.hasOwn(this.data, fieldName) ? this.data[fieldName] : null;
  }
}

/** @noRailsEquivalent PERMANENT */
export class FetchResponse {
  /** @noRailsEquivalent PERMANENT */
  data = new Map<string, string[]>();

  /** @noRailsEquivalent PERMANENT */
  static fromSuccessResponse(successResponse: SuccessResponse): FetchResponse | null {
    const axArgs = successResponse.getSignedNs(AX_NS_URI);
    if (axArgs?.["mode"] !== "fetch_response") return null;
    const args = new Map(Object.entries(axArgs));
    const aliases = new Map<string, string>();
    for (const [k, typeUri] of args) {
      if (!k.startsWith("type.")) continue;
      const name = k.slice("type.".length);
      if (/[,.]/.test(name)) return null;
      if (aliases.has(typeUri)) {
        throw new IndexError(
          `Cannot map ${typeUri} to alias ${name}. It is already mapped to alias ${aliases.get(typeUri)}`,
        );
      }
      aliases.set(typeUri, name);
    }

    const obj = new FetchResponse();
    const fetchValue = (key: string): string => {
      const value = args.get(key);
      if (value == null) throw new IndexError(`Missing ${key} in FetchResponse`);
      return value;
    };
    for (const [typeUri, name] of aliases) {
      const countS = args.get(`count.${name}`);
      const values: string[] = [];
      if (countS == null) {
        const value = fetchValue(`value.${name}`);
        if (value !== "") values.push(value);
      } else {
        const count = Number.parseInt(countS, 10) || 0;
        for (let i = 1; i <= count; i++) values.push(fetchValue(`value.${name}.${i}`));
      }
      obj.data.set(typeUri, values);
    }
    return obj;
  }

  /** @noRailsEquivalent PERMANENT */
  getSingle(typeUri: string): string | null {
    const values = this.data.get(typeUri) ?? [];
    if (values.length > 1) {
      throw new AXError(`More than one value present for ${rbInspect(typeUri)}`);
    }
    return values[0] ?? null;
  }
}

/** @noRailsEquivalent PERMANENT */
export class FailureResponse extends Response {
  static override STATUS = "failure";
  /** @noRailsEquivalent PERMANENT */
  message: string | null;
  /** @noRailsEquivalent PERMANENT */
  contact: string | null;
  /** @noRailsEquivalent PERMANENT */
  reference: string | null;

  constructor(
    message: string | null,
    contact: string | null = null,
    reference: string | null = null,
  ) {
    super();
    this.message = message;
    this.contact = contact;
    this.reference = reference;
  }
}

/** @noRailsEquivalent PERMANENT */
export class CancelResponse extends Response {
  static override STATUS = "cancel";
}

/** @noRailsEquivalent PERMANENT */
export class SetupNeededResponse extends Response {
  static override STATUS = "setup_needed";
  /** @noRailsEquivalent PERMANENT */
  setupUrl: string | null;

  constructor(setupUrl: string | null) {
    super();
    this.setupUrl = setupUrl;
  }
}

/** @noRailsEquivalent PERMANENT */
export class CheckIDRequest {
  /** @noRailsEquivalent PERMANENT */
  identifier: string;
  /** @noRailsEquivalent PERMANENT */
  store: Store;
  /** @noRailsEquivalent PERMANENT */
  returnToArgs: Record<string, string> = {};
  /** @noRailsEquivalent PERMANENT */
  extensions: unknown[] = [];

  constructor(identifier: string, store: Store) {
    this.identifier = identifier;
    this.store = store;
  }

  /** @noRailsEquivalent PERMANENT */
  addExtension(extensionRequest: unknown): void {
    this.extensions.push(extensionRequest);
  }

  /** @noRailsEquivalent PERMANENT */
  redirectUrl(realm: string, returnTo: string | null = null, immediate = false): Promise<string> {
    const query = Utils.buildQuery(this.returnToArgs);
    const url =
      returnTo != null && query !== ""
        ? `${returnTo}${returnTo.includes("?") ? "&" : "?"}${query}`
        : returnTo;
    const rp = new openid.RelyingParty(url!, realm, false, false, this.extensions);
    return currentStore.run(
      this.store,
      () =>
        new Promise((resolve, reject) =>
          rp.authenticate(this.identifier, immediate, (error, authUrl) => {
            if (isTimeout(error)) return reject(new Timeout.Error(String(error)));
            if (error != null || authUrl == null)
              return reject(new OpenIDError(error?.message ?? ""));
            const index = authUrl.search(/(?<=[?&])openid\.mode=/);
            const args = [...new URLSearchParams(authUrl.slice(index))];
            args.sort(([a], [b]) => (a < b ? -1 : 1));
            const a = args.map(([key, val]) => `${CGI.escape(key)}=${CGI.escape(val)}`);
            resolve(authUrl.slice(0, index) + a.join("&"));
          }),
        ),
    );
  }
}

/** @noRailsEquivalent PERMANENT */
export class IdResHandler {
  /** @noRailsEquivalent PERMANENT */
  message: Message;
  /** @noRailsEquivalent PERMANENT */
  currentUrl: string;
  /** @noRailsEquivalent PERMANENT */
  store: Store | null;
  /** @noRailsEquivalent PERMANENT */
  endpoint: Response["endpoint"];
  /** @noRailsEquivalent PERMANENT */
  _signedList: string[] | null = null;

  constructor(
    message: Message,
    currentUrl: string,
    store: Store | null = null,
    endpoint: Response["endpoint"] = null,
  ) {
    this.store = store;
    this.message = message;
    this.endpoint = endpoint;
    this.currentUrl = currentUrl;
    this.idRes();
  }

  /** @noRailsEquivalent PERMANENT */
  idRes(): void {
    this.checkForFields();
  }

  /** @noRailsEquivalent PERMANENT */
  openidNamespace(): string | null {
    return this.message.getOpenidNamespace();
  }

  /** @noRailsEquivalent PERMANENT */
  fetch(field: string, defaultValue: string | null = NO_DEFAULT): string | null {
    return this.message.getArg(OPENID_NS, field, defaultValue);
  }

  /** @noRailsEquivalent PERMANENT */
  signedList(): string[] {
    if (this._signedList == null) {
      const signedListStr = this.fetch("signed", null);
      if (signedListStr == null) {
        throw new ProtocolError("Response missing signed list");
      }

      this._signedList = signedListStr.split(",");
    }
    return this._signedList;
  }

  /** @noRailsEquivalent PERMANENT */
  checkForFields(): void {
    const basicFields = ["return_to", "assoc_handle", "sig", "signed"];
    const basicSigFields = ["return_to", "identity"];
    let requireFields: string[];
    let requireSigs: string[];

    switch (this.openidNamespace()) {
      case OPENID2_NS:
        requireFields = [...basicFields, "op_endpoint"];
        requireSigs = [
          ...basicSigFields,
          "response_nonce",
          "claimed_id",
          "assoc_handle",
          "op_endpoint",
        ];
        break;
      case OPENID1_NS:
      case OPENID11_NS:
        requireFields = [...basicFields, "identity"];
        requireSigs = basicSigFields;
        break;
      default:
        throw new RuntimeError(
          `check_for_fields doesn't know about namespace ${rbInspect(this.openidNamespace())}`,
        );
    }

    for (const field of requireFields) {
      if (!this.message.isKey(OPENID_NS, field)) {
        throw new ProtocolError(`Missing required field ${field}`);
      }
    }

    for (const field of requireSigs) {
      if (this.message.isKey(OPENID_NS, field) && !this.signedList().includes(field)) {
        throw new ProtocolError(`${rbInspect(field)} not signed`);
      }
    }
  }
}

/** @noRailsEquivalent PERMANENT */
export class Consumer {
  /** @noRailsEquivalent PERMANENT */
  session: Record<string, unknown>;
  /** @noRailsEquivalent PERMANENT */
  store: Store;

  constructor(session: Record<string, unknown>, store: Store) {
    this.session = session;
    this.store = store;
  }

  /** @noRailsEquivalent PERMANENT */
  begin(userUrl: string): CheckIDRequest {
    return new CheckIDRequest(userUrl, this.store);
  }

  /** @noRailsEquivalent PERMANENT */
  async complete(query: Record<string, string>, currentUrl: string): Promise<Response> {
    const message = Message.fromPostArgs(query);
    const mode = message.getArg(OPENID_NS, "mode", "invalid");
    switch (mode) {
      case "cancel":
        return this.completeCancel(message, currentUrl);
      case "error":
        return this.completeError(message, currentUrl);
      case "setup_needed":
        return this.completeSetupNeeded(message, currentUrl);
      case "id_res":
        return this.completeIdRes(message, currentUrl);
      default:
        return this.completeInvalid(message, currentUrl);
    }
  }

  /** @noRailsEquivalent PERMANENT */
  handleIdres(message: Message, currentUrl: string): IdResHandler {
    return new IdResHandler(message, currentUrl, this.store);
  }

  /** @noRailsEquivalent PERMANENT */
  completeInvalid(message: Message, _unusedReturnTo: string | null): Response {
    const mode = message.getArg(OPENID_NS, "mode", "<No mode set>");
    return new FailureResponse(`Invalid openid.mode: ${mode}`);
  }

  /** @noRailsEquivalent PERMANENT */
  completeCancel(_unusedMessage: Message, _unusedReturnTo: string | null): Response {
    return new CancelResponse();
  }

  /** @noRailsEquivalent PERMANENT */
  completeError(message: Message, _unusedReturnTo: string | null): Response {
    const error = message.getArg(OPENID_NS, "error");
    const contact = message.getArg(OPENID_NS, "contact");
    const reference = message.getArg(OPENID_NS, "reference");

    return new FailureResponse(error, contact, reference);
  }

  /** @noRailsEquivalent PERMANENT */
  completeSetupNeeded(message: Message, _unusedReturnTo: string | null): Response {
    if (message.isOpenid1()) {
      return this.completeInvalid(message, null);
    } else {
      const setupUrl = message.getArg(OPENID2_NS, "user_setup_url");
      return new SetupNeededResponse(setupUrl);
    }
  }

  /** @noRailsEquivalent PERMANENT */
  async completeIdRes(message: Message, currentUrl: string): Promise<Response> {
    if (message.isOpenid1()) {
      const setupUrl = message.getArg(OPENID_NS, "user_setup_url");
      if (setupUrl != null) {
        return new SetupNeededResponse(setupUrl);
      }
    }

    try {
      this.handleIdres(message, currentUrl);
    } catch (why) {
      if (!(why instanceof OpenIDError)) throw why;
      return new FailureResponse(why.message);
    }
    const args = message.toPostArgs();
    if (message.isOpenid1()) delete args["openid.claimed_id"];
    const url = new URL(currentUrl);
    url.search = Utils.buildQuery(args);
    const rp = new openid.RelyingParty(currentUrl, null, false, false, []);
    return currentStore.run(
      this.store,
      () =>
        new Promise((resolve, reject) =>
          rp.verifyAssertion(url.toString(), (error, result) => {
            if (isTimeout(error)) return reject(new Timeout.Error(String(error)));
            if (error != null || result?.authenticated !== true || result.claimedIdentifier == null)
              return resolve(new FailureResponse(error?.message ?? "authentication failed"));
            resolve(new SuccessResponse(result.claimedIdentifier, message.toPostArgs()));
          }),
        ),
    );
  }
}

class TimeoutResponse extends Response {
  static override STATUS = "failure";
}

class MissingResponse extends Response {
  static override STATUS = "missing";
}

export class OpenID {
  static TimeoutResponse = TimeoutResponse;
  static MissingResponse = MissingResponse;
  declare static SimpleAuth: typeof SimpleAuth;
  static HTTP_METHODS = ["GET", "HEAD", "PUT", "POST", "DELETE", "OPTIONS"];
  static RESPONSE = "rack.openid.response";
  static AUTHENTICATE_HEADER = "WWW-Authenticate";
  static AUTHENTICATE_REGEXP = /^OpenID/m;
  static URL_FIELD_SELECTOR = (field: unknown): boolean => /^https?:\/\//m.test(String(field));

  static buildHeader(params: Record<string, unknown> = {}): string {
    return (
      "OpenID " +
      Object.entries(params)
        .map(([key, value]) => {
          if (Array.isArray(value)) {
            return `${key}="${value.join(",")}"`;
          } else {
            return `${key}="${rbObjAsString(value)}"`;
          }
        })
        .join(", ")
    );
  }

  static parseHeader(str: string): Record<string, string | string[] | null> {
    const params: Record<string, string | string[] | null> = {};
    if (OpenID.AUTHENTICATE_REGEXP.test(str)) {
      str = str.replace(new RegExp(`${OpenID.AUTHENTICATE_REGEXP.source}\\s+`, "gm"), "");
      for (const pair of str.split(", ")) {
        const [key, ...rest] = pair.split("=");
        let value = rest.join("=");
        const unquoted = value.replace(/^"/gm, "");
        value = rbNilCheck(unquoted === value ? null : unquoted, "gsub!").replace(/"$/gm, "");
        const values = value.split(",");
        while (values.length > 0 && values.at(-1) === "") values.pop();
        params[key] = values.length > 1 ? values : (values[0] ?? null);
      }
    }
    return params;
  }

  /** @internal */
  _app: RackApp;
  /** @internal */
  _store: Store;

  constructor(app: RackApp, store: Store | null = null) {
    this._app = app;
    this._store = store ?? this.defaultStore();
  }

  /** @missingRailsArgs sanitize_params! — PERMANENT */
  async call(env: RackEnv): Promise<RackResponse> {
    const req = new Request(env);

    this.sanitizeParamsBang(req.GET);
    this.sanitizeParamsBang(req.POST);

    if (req.params["openid.mode"] != null) {
      await this.completeAuthentication(env);
    }

    const [status, headers, body] = (await rbProcCall(this._app, env)) as RackResponse;

    const qs = (headers as Record<string, unknown>)[OpenID.AUTHENTICATE_HEADER] as
      string | undefined;
    if (
      Number.parseInt(String(status), 10) === 401 &&
      qs != null &&
      OpenID.AUTHENTICATE_REGEXP.test(qs)
    ) {
      return this.beginAuthentication(env, qs);
    } else {
      return [status, headers, body];
    }
  }

  /** @internal */
  sanitizeParamsBang(params: Record<string, unknown>): void {
    for (const param of ["openid.sig", "openid.response_nonce"]) {
      const value = params[param];
      if (value != null && value !== false) params[param] = String(value).replaceAll(" ", "+");
    }
  }

  /** @internal */
  async beginAuthentication(env: RackEnv, qs: string): Promise<RackResponse> {
    const req = new Request(env);
    const params = OpenID.parseHeader(qs);
    const session = env["rack.session"] as Record<string, unknown> | null | undefined;

    if (!session) {
      throw new RuntimeError("Rack::OpenID requires a session");
    }

    const consumer = new Consumer(session, this._store);
    const identifier = (params["identifier"] ?? params["identity"]) as string;

    try {
      const oidreq = consumer.begin(identifier);
      this.addSimpleRegistrationFields(oidreq, params);
      this.addAttributeExchangeFields(oidreq, params);
      this.addOauthFields(oidreq, params);
      this.addPapeFields(oidreq, params);

      const url = await this.openIdRedirectUrl(req, oidreq, params);
      return this.redirectTo(url);
    } catch (e) {
      if (!(e instanceof OpenIDError || e instanceof Timeout.Error)) throw e;
      env[OpenID.RESPONSE] = new MissingResponse();
      return (await rbProcCall(this._app, env)) as RackResponse;
    }
  }

  /** @internal */
  async completeAuthentication(env: RackEnv): Promise<void> {
    const req = new Request(env);
    const session = env["rack.session"] as Record<string, unknown> | null | undefined;

    if (!session) {
      throw new RuntimeError("Rack::OpenID requires a session");
    }

    const oidresp = await this.timeoutProtectionFromIdentityServer(() => {
      const consumer = new Consumer(session, this._store);
      return consumer.complete(this.flattenParams(req.params), req.url);
    });

    env[OpenID.RESPONSE] = oidresp;

    const method = req.GET["_method"] as string | undefined;
    this.overrideRequestMethod(env, method);

    this.sanitizeQueryString(env);
  }

  /** @internal */
  flattenParams(params: Record<string, unknown>): Record<string, string> {
    return Utils.parseQuery(Utils.buildNestedQuery(params)) as Record<string, string>;
  }

  /** @internal */
  overrideRequestMethod(env: RackEnv, method: string | null | undefined): void {
    if (method == null) return;
    method = method.toUpperCase();
    if (OpenID.HTTP_METHODS.includes(method)) {
      env["REQUEST_METHOD"] = method;
    }
  }

  /** @internal */
  sanitizeQueryString(env: RackEnv): void {
    const queryHash = env["rack.request.query_hash"] as Record<string, unknown>;
    delete queryHash["_method"];
    for (const key of Object.keys(queryHash)) {
      if (/^openid\./m.test(key)) delete queryHash[key];
    }

    env["QUERY_STRING"] = env["rack.request.query_string"] = Utils.buildQuery(
      env["rack.request.query_hash"] as Record<string, string>,
    );

    const qs = env["QUERY_STRING"] as string;
    let requestUri = (env["PATH_INFO"] as string | undefined) ?? "";
    if (qs !== "") requestUri += "?" + qs;
    env["REQUEST_URI"] = requestUri;
  }

  /** @internal */
  schemeWithHostAndPort(req: Request, host: string | null = null): string {
    let url = req.scheme + "://";
    url += host ?? req.host;

    const [scheme, port] = [req.scheme, Number(req.port)];
    if ((scheme === "https" && port !== 443) || (scheme === "http" && port !== 80)) {
      url += `:${port}`;
    }

    return url;
  }

  /** @internal */
  realm(req: Request, domain: string | null = null): string {
    if (domain != null) {
      return this.schemeWithHostAndPort(req, domain);
    } else {
      return this.schemeWithHostAndPort(req);
    }
  }

  /** @internal */
  requestUrl(req: Request): string {
    let url = this.schemeWithHostAndPort(req);
    url += req.scriptName;
    url += req.pathInfo;
    if (String(req.queryString ?? "").length > 0) url += `?${req.queryString}`;
    return url;
  }

  /** @internal */
  redirectTo(url: string): RackResponse {
    return [303, { "Content-Type": "text/html", Location: url }, []];
  }

  /** @internal */
  openIdRedirectUrl(
    req: Request,
    oidreq: CheckIDRequest,
    options: Record<string, unknown>,
  ): Promise<string> {
    const trustRoot = options["trust_root"] as string | undefined;
    let returnTo = options["return_to"] as string | undefined;
    let method = options["method"] as string | undefined;
    const immediate = options["immediate"] === "true";

    const realm = this.realm(req, (options["realm_domain"] as string | undefined) ?? null);
    const requestUrl = this.requestUrl(req);

    if (returnTo != null) {
      method ??= "get";
    } else {
      returnTo = requestUrl;
      method ??= req.requestMethod;
    }

    method = String(method).toLowerCase();
    if (method !== "get") oidreq.returnToArgs["_method"] = method;
    return oidreq.redirectUrl(trustRoot ?? realm, returnTo ?? requestUrl, immediate);
  }

  /**
   * @internal
   * @missingRailsArgs new — PERMANENT
   */
  addSimpleRegistrationFields(oidreq: CheckIDRequest, fields: Record<string, unknown>): void {
    const sregreq: Record<string, string> = {};

    const required = [fields["required"] ?? []].flat().filter((f) => !OpenID.URL_FIELD_SELECTOR(f));
    if (required.length > 0) for (const f of required) sregreq[String(f)] = "required";

    const optional = [fields["optional"] ?? []].flat().filter((f) => !OpenID.URL_FIELD_SELECTOR(f));
    if (optional.length > 0) for (const f of optional) sregreq[String(f)] = "optional";

    const policyUrl = fields["policy_url"];
    if (policyUrl != null && policyUrl !== false) sregreq["policy_url"] = String(policyUrl);

    oidreq.addExtension(new openid.SimpleRegistration(sregreq));
  }

  /**
   * @internal
   * @missingRailsArgs new — PERMANENT
   */
  addAttributeExchangeFields(oidreq: CheckIDRequest, fields: Record<string, unknown>): void {
    const axreq: Record<string, string> = {};

    const required = [fields["required"] ?? []].flat().filter(OpenID.URL_FIELD_SELECTOR);
    const optional = [fields["optional"] ?? []].flat().filter(OpenID.URL_FIELD_SELECTOR);

    if (required.length > 0 || optional.length > 0) {
      for (const field of required) {
        axreq[String(field)] = "required";
      }

      for (const field of optional) {
        axreq[String(field)] = "optional";
      }

      oidreq.addExtension(new openid.AttributeExchange(axreq));
    }
  }

  /**
   * @internal
   * @missingRailsArgs new — PERMANENT
   */
  addOauthFields(oidreq: CheckIDRequest, fields: Record<string, unknown>): void {
    let consumer: unknown;
    let scope: unknown;
    if (
      (consumer = fields["oauth[consumer]"]) != null &&
      consumer !== false &&
      (scope = fields["oauth[scope]"]) != null &&
      scope !== false
    ) {
      const oauthreq = new openid.OAuthHybrid({
        consumerKey: consumer,
        scope: [scope].flat().join(" "),
      });
      oidreq.addExtension(oauthreq);
    }
  }

  /** @internal */
  addPapeFields(oidreq: CheckIDRequest, fields: Record<string, unknown>): void {
    let preferredAuthPolicies = fields["pape[preferred_auth_policies]"] as
      string | string[] | undefined;
    const maxAuthAge = fields["pape[max_auth_age]"];
    if (preferredAuthPolicies != null || (maxAuthAge != null && maxAuthAge !== false)) {
      if (typeof preferredAuthPolicies === "string")
        preferredAuthPolicies = preferredAuthPolicies
          .split(/\s+/)
          .filter((policy) => policy !== "");
      const papeRequest = new openid.PAPE({
        preferred_auth_policies: (preferredAuthPolicies ?? []).join(" "),
        ...(maxAuthAge != null ? { max_auth_age: maxAuthAge } : {}),
      });
      oidreq.addExtension(papeRequest);
    }
  }

  /** @internal */
  defaultStore(): Store {
    return new Memory();
  }

  /** @internal */
  async timeoutProtectionFromIdentityServer(block: () => Promise<Response>): Promise<Response> {
    try {
      return await block();
    } catch (e) {
      if (!(e instanceof Timeout.Error)) throw e;
      return new TimeoutResponse();
    }
  }
}

Rack.OpenID = OpenID;

declare module "openid" {
  export class SimpleRegistration {
    constructor(options: Record<string, string>);
  }
  export class AttributeExchange {
    constructor(options: Record<string, string>);
  }
  export class OAuthHybrid {
    constructor(options: Record<string, unknown>);
  }
  export class PAPE {
    constructor(options: Record<string, unknown>);
  }
}

declare module "@blazetrails/rack" {
  interface RackNamespace {
    OpenID?: typeof OpenID;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => OpenID, null, "Rack::OpenID"]]);
