import { Request, Response, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { CGI } from "@blazetrails/ruby-compat/cgi";
import { getCrypto } from "@blazetrails/ruby-compat/crypto-adapter";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { base64ToNum, DiffieHellman, numToBase64 } from "../../lib/rack/openid.js";

const OPENID2_NS = "http://specs.openid.net/auth/2.0";
const SREG_NS = "http://openid.net/extensions/sreg/1.1";
const SECRET_LIFETIME = 14 * 24 * 60 * 60;
const HASHES: Record<string, string> = { "HMAC-SHA1": "sha1", "HMAC-SHA256": "sha256" };
const SECRET_SIZES: Record<string, number> = { "HMAC-SHA1": 20, "HMAC-SHA256": 32 };

type Args = Record<string, string>;

export interface Config {
  identity: string;
  sreg: Args;
}

export type Storage = Map<string, Association>;

export interface ServerOptions {
  storage?: Storage;
  dhPrivate?: (consumerPubkey: bigint) => bigint;
}

function appendArgs(url: string, args: Args): string {
  const query = Object.keys(args)
    .sort()
    .map((key) => `${CGI.escape(`openid.${key}`)}=${CGI.escape(args[key])}`)
    .join("&");
  return `${url}${url.includes("?") ? "&" : "?"}${query}`;
}

function dictToKv(args: Args): string {
  return Object.entries(args)
    .map(([key, value]) => `${key}:${value}\n`)
    .join("");
}

class Association {
  handle: string;
  secret: Uint8Array;
  assocType: string;

  constructor(assocType: string) {
    this.handle = `{${assocType}}{${SecureRandom.hex(8)}}`;
    this.secret = getCrypto().randomBytes(SECRET_SIZES[assocType]);
    this.assocType = assocType;
  }

  getMessageSignature(message: Args): string {
    const pairs = message["signed"].split(",").map((field) => [field, message[field] ?? ""]);
    return getCrypto()
      .createHmac(HASHES[this.assocType], this.secret)
      .update(dictToKv(Object.fromEntries(pairs)))
      .digest("base64");
  }

  signMessage(message: Args): Args {
    const signedMessage: Args = { ...message, assoc_handle: this.handle };
    signedMessage["signed"] = [...Object.keys(signedMessage), "signed"].sort().join(",");
    signedMessage["sig"] = this.getMessageSignature(signedMessage);
    return signedMessage;
  }
}

class Signatory {
  store: Storage;

  constructor(store: Storage) {
    this.store = store;
  }

  verify(assocHandle: string, message: Args): boolean {
    const assoc = this.getAssociation(assocHandle, true);
    return assoc != null && assoc.getMessageSignature(message) === message["sig"];
  }

  sign(message: Args, assocHandle: string | undefined): Args {
    let assoc = assocHandle == null ? null : this.getAssociation(assocHandle, false);
    if (assoc == null) {
      if (assocHandle != null) message = { ...message, invalidate_handle: assocHandle };
      assoc = this.createAssociation(true);
    }
    return assoc.signMessage(message);
  }

  createAssociation(dumb = true, assocType = "HMAC-SHA1"): Association {
    const assoc = new Association(assocType);
    this.store.set(this.key(assoc.handle, dumb), assoc);
    return assoc;
  }

  getAssociation(assocHandle: string, dumb: boolean): Association | null {
    return this.store.get(this.key(assocHandle, dumb)) ?? null;
  }

  invalidate(assocHandle: string, dumb: boolean): void {
    this.store.delete(this.key(assocHandle, dumb));
  }

  private key(assocHandle: string, dumb: boolean): string {
    return `${dumb ? "dumb" : "normal"}|${assocHandle}`;
  }
}

class PlainTextServerSession {
  sessionType = "no-encryption";
  allowedAssocTypes = ["HMAC-SHA1", "HMAC-SHA256"];

  answer(secret: Uint8Array): Args {
    return { mac_key: Base64.strictEncode64(secret) };
  }
}

class DiffieHellmanSHA1ServerSession {
  sessionType = "DH-SHA1";
  allowedAssocTypes = ["HMAC-SHA1"];
  hashFunc = Digest.SHA1;
  private dh: DiffieHellman;
  private consumerPubkey: bigint;

  constructor(message: Args, dhPrivate: ServerOptions["dhPrivate"]) {
    this.consumerPubkey = base64ToNum(message["dh_consumer_public"]);
    this.dh = new DiffieHellman(
      message["dh_modulus"] == null ? null : base64ToNum(message["dh_modulus"]),
      message["dh_gen"] == null ? null : base64ToNum(message["dh_gen"]),
      dhPrivate?.(this.consumerPubkey),
    );
  }

  answer(secret: Uint8Array): Args {
    const macKey = this.dh.xorSecret(this.hashFunc, this.consumerPubkey, secret);
    return {
      dh_server_public: numToBase64(this.dh.public),
      enc_mac_key: Base64.strictEncode64(macKey),
    };
  }
}

class DiffieHellmanSHA256ServerSession extends DiffieHellmanSHA1ServerSession {
  override sessionType = "DH-SHA256";
  override allowedAssocTypes = ["HMAC-SHA256"];
  override hashFunc = Digest.SHA256;
}

export class ServerApp {
  private serverOptions: ServerOptions;
  private sregFields: Args;

  constructor(config: Config, serverOptions: ServerOptions) {
    this.serverOptions = serverOptions;
    this.sregFields = config.sreg;
  }

  call(env: RackEnv): RackResponse {
    const request = new Request(env);
    const signatory = new Signatory(this.serverOptions.storage!);
    const openidRequest: Args = {};
    for (const [key, value] of Object.entries(request.params)) {
      if (key.startsWith("openid.")) openidRequest[key.slice("openid.".length)] = value as string;
    }

    switch (openidRequest["mode"]) {
      case undefined:
        return this.success(
          "<html><body><h1>ROTS => This is an OpenID endpoint</h1></body></html>",
        );
      case "associate":
        return this.success(dictToKv(this.associate(signatory, openidRequest)));
      case "check_authentication":
        return this.success(dictToKv(this.checkAuthentication(signatory, openidRequest)));
      case "checkid_setup":
        return this.redirect(this.processCheckidRequest(signatory, openidRequest, request));
      default:
        return this.badRequest();
    }
  }

  private associate(signatory: Signatory, openidRequest: Args): Args {
    const session = this.session(openidRequest);
    const assocType = openidRequest["assoc_type"];
    if (!session.allowedAssocTypes.includes(assocType)) {
      return {
        ns: OPENID2_NS,
        error: `Session type ${session.sessionType} does not support association type ${assocType}`,
      };
    }
    const assoc = signatory.createAssociation(false, assocType);
    return {
      ns: OPENID2_NS,
      expires_in: String(SECRET_LIFETIME),
      assoc_type: assoc.assocType,
      assoc_handle: assoc.handle,
      ...session.answer(assoc.secret),
      session_type: session.sessionType,
    };
  }

  private session(message: Args): PlainTextServerSession | DiffieHellmanSHA1ServerSession {
    switch (message["session_type"]) {
      case "DH-SHA1":
        return new DiffieHellmanSHA1ServerSession(message, this.serverOptions.dhPrivate);
      case "DH-SHA256":
        return new DiffieHellmanSHA256ServerSession(message, this.serverOptions.dhPrivate);
      default:
        return new PlainTextServerSession();
    }
  }

  private checkAuthentication(signatory: Signatory, openidRequest: Args): Args {
    const assocHandle = openidRequest["assoc_handle"];
    const isValid = signatory.verify(assocHandle, { ...openidRequest, mode: "id_res" });
    signatory.invalidate(assocHandle, true);
    const response: Args = { ns: OPENID2_NS, is_valid: String(isValid) };
    const invalidateHandle = openidRequest["invalidate_handle"];
    if (invalidateHandle != null) {
      const assoc = signatory.getAssociation(invalidateHandle, false);
      if (assoc == null) response["invalidate_handle"] = invalidateHandle;
    }
    return response;
  }

  private processCheckidRequest(
    signatory: Signatory,
    openidRequest: Args,
    request: Request,
  ): string {
    const returnTo = openidRequest["return_to"];
    if (openidRequest["success"] !== "true") {
      return appendArgs(returnTo, { ns: OPENID2_NS, mode: "cancel" });
    }
    const message = {
      ns: OPENID2_NS,
      mode: "id_res",
      op_endpoint: this.opEndpoint(request),
      return_to: returnTo,
      response_nonce: `${new Date().toISOString().slice(0, 19)}Z${SecureRandom.hex(3)}`,
      identity: openidRequest["identity"],
      claimed_id: openidRequest["claimed_id"],
      ...this.processSregExtension(openidRequest),
    };
    return appendArgs(returnTo, signatory.sign(message, openidRequest["assoc_handle"]));
  }

  private processSregExtension(openidRequest: Args): Args {
    if (openidRequest["ns.sreg"] !== SREG_NS) return {};
    const response: Args = { "ns.sreg": SREG_NS };
    for (const list of ["sreg.required", "sreg.optional"]) {
      for (const field of (openidRequest[list] ?? "").split(",")) {
        if (Object.hasOwn(this.sregFields, field)) {
          response[`sreg.${field}`] = this.sregFields[field];
        }
      }
    }
    return response;
  }

  private redirect(uri: string): RackResponse {
    return [303, { "content-length": "0", "content-type": "text/plain", Location: uri }, []];
  }

  private badRequest(): RackResponse {
    return [400, { "content-type": "text/plain", "content-length": "0" }, []];
  }

  private success(text = ""): RackResponse {
    return new Response(text).finish() as RackResponse;
  }

  private opEndpoint(request: Request): string {
    return (/(.*\?openid.success=true)/.exec(request.url) ?? /([^?]*)/.exec(request.url)!)[1];
  }
}

export class IdentityPageApp {
  private config: Config;

  constructor(config: Config, _serverOptions: ServerOptions) {
    this.config = config;
  }

  call(env: RackEnv): RackResponse {
    const opEndpoint = this.opEndpoint(new Request(env));
    return new Response(`<html>
  <head>
  <link rel="openid2.provider" href="${opEndpoint}" />
  <link rel="openid.server" href="${opEndpoint}" />
  </head>
  <body>
    <h1>This is ${this.config.identity} identity page</h1>
  </body>
</html>
`).finish() as RackResponse;
  }

  private opEndpoint(request: Request): string {
    const success = request.params["openid.success"] != null;
    return `http://${request.host}:${request.port}/server/${success ? "?openid.success=true" : ""}`;
  }
}
