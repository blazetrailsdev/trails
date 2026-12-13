import type { RackApp } from "@blazetrails/rack";
import { RACK_ERRORS, Utils } from "@blazetrails/rack";
import * as RubyCompatBase64 from "@blazetrails/ruby-compat/base64";
import * as RubyCompatJSON from "@blazetrails/ruby-compat/json";
import * as RubyCompatMarshal from "@blazetrails/ruby-compat/marshal";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { rbFCaller } from "@blazetrails/ruby-compat/backtrace-location";
import { DelegateClass } from "@blazetrails/ruby-compat/delegate";
import { hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import { constSet } from "@blazetrails/ruby-compat/include";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { rbStrRpartition } from "@blazetrails/ruby-compat/string/sub";
import { Zlib } from "@blazetrails/ruby-compat/zlib";

import { isTruthy, PersistedSecure, type PersistedRequest } from "./abstract/id.js";
import * as Session from "./abstract/id.js";
import { RACK_SESSION_UNPACKED_COOKIE_DATA } from "./constants.js";
import { Encryptor, type EncryptorOptions } from "./encryptor.js";

interface Coder {
  encode(str: unknown): unknown;
  decode(str: unknown): unknown;
}

interface RackErrors {
  puts(string?: string): unknown;
}

export class Cookie extends PersistedSecure {
  static Base64 = class Base64 {
    encode(str: string | Uint8Array): string {
      return RubyCompatBase64.Base64.strictEncode64(str);
    }

    decode(str: string): unknown {
      return RubyCompatBase64.Base64.decode64(str);
    }

    static Marshal = class Marshal extends Base64 {
      override encode(str: unknown): string {
        return super.encode(RubyCompatMarshal.Marshal.dump(str));
      }

      override decode(str: string | null): unknown {
        if (!isTruthy(str)) return null;
        try {
          return RubyCompatMarshal.Marshal.load(super.decode(str!));
        } catch (error) {
          if (!(error instanceof StandardError)) throw error;
          return null;
        }
      }
    };

    static JSON = class JSON extends Base64 {
      override encode(obj: unknown): string {
        return super.encode(RubyCompatJSON.JSON.dump(obj));
      }

      override decode(str: string | null): unknown {
        if (!isTruthy(str)) return null;
        try {
          return RubyCompatJSON.JSON.parse(super.decode(str!) as Uint8Array);
        } catch (error) {
          if (!(error instanceof StandardError || error instanceof SyntaxError)) throw error;
          return null;
        }
      }
    };

    static ZipJSON = class ZipJSON extends Base64 {
      override encode(obj: unknown): string {
        return super.encode(Zlib.Deflate.deflate(RubyCompatJSON.JSON.dump(obj)));
      }

      override decode(str: string | null): unknown {
        try {
          if (!isTruthy(str)) return null;
          return RubyCompatJSON.JSON.parse(Zlib.Inflate.inflate(super.decode(str!) as Uint8Array));
        } catch (error) {
          if (!(error instanceof StandardError || error instanceof SyntaxError)) throw error;
          return null;
        }
      }
    };
  };

  static Identity = class Identity {
    encode<T>(str: T): T {
      return str;
    }
    decode<T>(str: T): T {
      return str;
    }
  };

  static Marshal = class Marshal {
    encode(str: unknown): Uint8Array {
      return RubyCompatMarshal.Marshal.dump(str);
    }

    decode(str: string | null): unknown {
      if (isTruthy(str)) return RubyCompatMarshal.Marshal.load(str);
      return null;
    }
  };

  readonly coder: Coder;
  readonly encryptors: Encryptor[];
  private legacyHmac: unknown;
  private legacyHmacSecret: unknown;
  private legacyHmacCoder: Coder | undefined;

  constructor(app?: RackApp, options: Record<string, unknown> = {}) {
    const secrets = rbFArray(isTruthy(options["secrets"]) ? options["secrets"] : options["secret"]);

    const encryptorOpts = {
      purpose: options["key"],
      serializeJson: options["serializeJson"],
    } as EncryptorOptions;

    super(app, {
      ...options,
      coder: isTruthy(options["coder"]) ? options["coder"] : new Cookie.Base64.Marshal(),
      cookieOnly: true,
    });

    this.encryptors = secrets.map((secret) => new Encryptor(secret, encryptorOpts));

    if ("legacyHmacSecret" in options || "secret" in options) {
      this.legacyHmac = Object.hasOwn(options, "legacyHmac") ? options.legacyHmac : "SHA1";

      this.legacyHmacSecret = isTruthy(options["legacyHmacSecret"])
        ? options["legacyHmacSecret"]
        : options["secret"];
      this.legacyHmacCoder = Object.hasOwn(options, "legacyHmacCoder")
        ? (options.legacyHmacCoder as Coder)
        : new Cookie.Base64.Marshal();
    } else {
      this.legacyHmac = false;
    }

    if (!isTruthy(this.isSecure(options))) {
      warn(`        SECURITY WARNING: No secret option provided to Rack::Session::Cookie.
        This poses a security threat. It is strongly recommended that you
        provide a secret to prevent exploits that may be possible from crafted
        cookies. This will not be supported in future versions of Rack, and
        future versions will even invalidate your existing user cookies.

        Called from: ${rbFCaller()[0]}.
`);
    }

    if (!isTruthy(options["coder"])) options["coder"] = this.defaultOptions["coder"];
    this.coder = options["coder"] as Coder;

    options["cookieOnly"] = true;
  }

  /** @internal */
  override findSession(req: PersistedRequest, _sid: unknown): [unknown, Record<string, unknown>] {
    let data = this.unpackedCookieData(req);
    data = this.persistentSessionIdBang(data);
    return [hashAref(data, "session_id"), data as Record<string, unknown>];
  }

  /** @internal */
  override extractSessionId(request: PersistedRequest): Session.SessionId | null | false {
    const data = this.unpackedCookieData(request);
    return (data == null ? null : hashAref(data, "session_id")) as Session.SessionId | null;
  }

  /** @internal */
  private unpackedCookieData(request: PersistedRequest): object {
    return request.fetchHeader<object>(RACK_SESSION_UNPACKED_COOKIE_DATA, (k) => {
      let sessionData: unknown = null;
      const cookieData = hashAref(request.cookies, this.key) as string | undefined;
      if (isTruthy(cookieData)) {
        for (const encryptor of this.encryptors) {
          try {
            sessionData = encryptor.decrypt(cookieData!);
            break;
          } catch (error) {
            if (!(error instanceof Encryptor.Error)) throw error;
            (request.env[RACK_ERRORS] as RackErrors).puts(
              `Session cookie encryptor error: ${error.message}`,
            );

            continue;
          }
        }

        if (!isTruthy(sessionData) && isTruthy(this.legacyHmacSecret)) {
          let digest: string;
          [sessionData, , digest] = rbStrRpartition(cookieData!, "--");
          if (!this.isLegacyDigestMatch(sessionData as string, digest)) sessionData = null;

          sessionData = this.legacyHmacCoder!.decode(sessionData);
        } else if (!isTruthy(sessionData) && this.encryptors.length === 0 && isTruthy(this.coder)) {
          sessionData = this.coder.decode(cookieData);
        }
      }

      return request.setHeader(k, isTruthy(sessionData) ? sessionData : {}) as object;
    });
  }

  /** @internal */
  private persistentSessionIdBang(data: object | null, sid: unknown = null): object {
    data ||= {};
    if (!isTruthy(hashAref(data, "session_id"))) {
      hashAset(data, "session_id", isTruthy(sid) ? sid : this.generateSid());
    }
    return data;
  }

  static SessionId = class extends DelegateClass(Session.SessionId) {
    /** @internal */
    _cookieValue: string;

    override get cookieValue(): string {
      return this._cookieValue;
    }

    constructor(sessionId: unknown, cookieValue: string) {
      super(sessionId);
      this._cookieValue = cookieValue;
    }
  };

  /** @internal */
  override async writeSession(
    req: PersistedRequest,
    sessionId: unknown,
    session: Record<string, unknown>,
    _options: Record<string, unknown>,
  ): Promise<unknown> {
    session = { ...session, session_id: sessionId };
    const sessionData = this.encodeSessionData(session) as string;

    if (sessionData.length > 4096 - this.key.length) {
      (req.getHeader(RACK_ERRORS) as unknown as RackErrors).puts(
        "Warning! Rack::Session::Cookie data size exceeds 4K.",
      );
      return null;
    } else {
      return new Cookie.SessionId(sessionId, sessionData);
    }
  }

  /** @internal */
  override async deleteSession(
    _req: PersistedRequest,
    _sessionId: unknown,
    options: Record<string, unknown>,
  ): Promise<unknown> {
    if (!isTruthy(hashAref(options, "drop"))) return this.generateSid();
    return null;
  }

  /** @internal */
  private isLegacyDigestMatch(data: string | null, digest: string | null): boolean {
    if (!(isTruthy(data) && isTruthy(digest))) return false;

    return Utils.secureCompare(digest!, this.legacyGenerateHmac(data!));
  }

  /** @internal */
  private legacyGenerateHmac(data: string): string {
    return OpenSSL.HMAC.hexdigest(this.legacyHmac as string, this.legacyHmacSecret as string, data);
  }

  /** @internal */
  private encodeSessionData(session: Record<string, unknown>): unknown {
    if (this.encryptors.length === 0) {
      return this.coder.encode(session);
    } else {
      return this.encryptors[0].encrypt(session);
    }
  }

  /** @internal */
  private isSecure(options: Record<string, unknown>): unknown {
    return (
      this.encryptors.length !== 0 ||
      this.legacyHmac ||
      (options["coder"] && options["letCoderHandleSecureEncoding"])
    );
  }
}

constSet(Cookie.Base64, "Marshal", Cookie.Base64.Marshal);
constSet(Cookie, "Marshal", Cookie.Marshal);
