import { OAuth2 as TopLevelOAuth2 } from "@blazetrails/oauth2";
import { OmniAuth, Strategies } from "@blazetrails/omniauth";
import { Strategy, type Options, type StrategyHost } from "@blazetrails/omniauth/strategy.js";
import {
  ClassMethods,
  type ClassMethodsHost,
} from "@blazetrails/omniauth/strategy/class-methods.js";
import { Utils } from "@blazetrails/rack";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { toA } from "@blazetrails/ruby-compat/array";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { Errno } from "@blazetrails/ruby-compat/errno";
import {
  Hash,
  dup,
  eachPair,
  fetch,
  hashAref,
  hashAset,
  hashDelete,
  keys,
  merge,
} from "@blazetrails/ruby-compat/hash";
import { include, included, rbCallSuper } from "@blazetrails/ruby-compat/include";
import {
  isPlainHash,
  rbInspect,
  rbModToS,
  rbObjAsString,
  rbObjRespondTo,
  rbProcCall,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { SocketError } from "@blazetrails/ruby-compat/socket";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Timeout } from "@blazetrails/ruby-compat/timeout";

type OAuth2Class = ClassMethodsHost & typeof ClassMethods;
type Client = InstanceType<typeof TopLevelOAuth2.Client>;
type AccessToken = InstanceType<typeof TopLevelOAuth2.AccessToken>;
type Params = Record<string, unknown>;
type SignIns = Record<string, Params>;
type Fetcher = <T extends object>(
  this: { prototype: T },
  block?: (this: T, context: T) => unknown,
) => unknown;

export class CallbackError extends StandardError {
  error: unknown;
  errorReason: unknown;
  errorUri: unknown;

  constructor(error: unknown, errorReason: unknown = null, errorUri: unknown = null) {
    super();
    this.error = error;
    this.errorReason = errorReason;
    this.errorUri = errorUri;
  }

  override get message(): string {
    return [this.error, this.errorReason, this.errorUri].filter((x) => x != null).join(" | ");
  }
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface OAuth2 extends StrategyHost {}

export class OAuth2 {
  static readonly MAX_STORED_SIGN_INS: number = 3;
  static readonly CallbackError: typeof CallbackError = CallbackError;

  /** @noRailsEquivalent PERMANENT */
  declare static args: (args?: unknown) => unknown[] | undefined;
  /** @noRailsEquivalent PERMANENT */
  declare static option: (name: string, value?: unknown) => unknown;
  /** @noRailsEquivalent PERMANENT */
  declare static configure: (
    options?: Params | null,
    block?: (options: Options) => unknown,
  ) => unknown;
  /** @noRailsEquivalent PERMANENT */
  declare static uid: Fetcher;
  /** @noRailsEquivalent PERMANENT */
  declare static info: Fetcher;
  /** @noRailsEquivalent PERMANENT */
  declare static extra: Fetcher;
  /** @noRailsEquivalent PERMANENT */
  declare static credentials: Fetcher;

  accessToken: AccessToken | null = null;

  /** @internal */
  _storedSignIn: Params | null = null;

  /** @noRailsEquivalent PERMANENT */
  static defaultOptions(this: ClassMethodsHost): Options {
    if (this !== (OAuth2 as unknown) && !Object.hasOwn(this, "_defaultOptions")) {
      this.defaultOptions = OAuth2.defaultOptions;
      ClassMethods.defaultOptions.call(this);
      Strategy[included](this);
    }
    return ClassMethods.defaultOptions.call(this);
  }

  /** @inlinedFrom OmniAuth::Strategy#initialize omniauth/v2.4.2/lib/omniauth/strategy.rb:50-68 */
  constructor(app: unknown, ...args: unknown[]) {
    const block =
      typeof args.at(-1) === "function" ? (args.pop() as (o: Options) => unknown) : null;
    const klass = this.constructor as unknown as OAuth2Class;
    this.app = app;
    this.env = null!;
    this.options = klass.defaultOptions().dup();

    if (isPlainHash(args.at(-1)) || args.at(-1) instanceof Hash)
      this.options.deepMergeBang(args.pop());
    if (!rtest(this.options.get("name"))) {
      this.options.set(
        "name",
        rbModToS(klass as never)
          .split("::")
          .at(-1)!
          .toLowerCase(),
      );
    }

    for (const arg of klass.args()!) {
      if (args.length === 0) break;

      this.options.set(arg, args.shift());
    }

    if (args.length !== 0)
      throw new ArgumentError(`Received wrong number of arguments. ${rbInspect(args)}`);

    if (block != null) block(this.options);
  }

  client(): Client {
    return new TopLevelOAuth2.Client(
      this.options.clientId as string | null,
      this.options.clientSecret as string | null,
      this.deepSymbolize(this.options.clientOptions as object),
    );
  }

  async requestPhase(): Promise<unknown> {
    if (rbObjAsString(this.client().id) === "")
      return await this.failBang("missing-client-id", new OmniAuth.Error("client_id is missing"));

    return await this.redirect(
      this.client()
        .authCode()
        .authorizeUrl(merge({ redirect_uri: this.callbackUrl() }, await this.authorizeParams())),
    );
  }

  async authorizeParams(): Promise<Options> {
    const authorizeParams = this.options.authorizeParams as Options;
    authorizeParams.set("state", SecureRandom.hex(24));

    if (OmniAuth.config().testMode) {
      const testEnv = (this.env ??= {});
      testEnv["rack.session"] ??= {};
    }

    const params = authorizeParams
      .merge(await this.optionsFor("authorize"))
      .merge(await this.pkceAuthorizeParams());

    const state = params.fetch("state");
    const redirectUri =
      this.client().options.redirectUri ?? params.get("redirect_uri") ?? this.callbackUrl();
    await hashAset(this.session(), "omniauth.state", state);
    await hashAset(this.session(), "omniauth.redirect_uri", redirectUri);
    await this.storeSignIn(rbObjAsString(state), redirectUri);
    await this.rememberSignIn(rbObjAsString(state));

    return params;
  }

  callbackSignInKey(): unknown {
    return this.request().params["state"];
  }

  async tokenParams(): Promise<Options> {
    return (this.options.tokenParams as Options)
      .merge(await this.optionsFor("token"))
      .merge(await this.pkceTokenParams());
  }

  async callbackPhase(): Promise<unknown> {
    try {
      await this.storedSignIn();
      const params = this.request().params as Params;
      const error = params["error_reason"] ?? params["error"];
      if (await this.isCsrfDetected()) {
        return await this.failBang(
          "csrf-detected",
          new CallbackError("csrf-detected", "CSRF detected"),
        );
      } else if (error != null) {
        return await this.failBang(
          error as string,
          new CallbackError(
            params["error"] ?? null,
            params["error_description"] ?? params["error_reason"] ?? null,
            params["error_uri"] ?? null,
          ),
        );
      } else {
        this.accessToken = await this.fetchAccessToken();
        return await rbCallSuper(this, OAuth2.prototype.callbackPhase);
      }
    } catch (e) {
      if (e instanceof TopLevelOAuth2.Error || e instanceof CallbackError) {
        return await this.failBang("invalid-credentials", e);
      } else if (
        e instanceof Timeout.Error ||
        e instanceof Errno.ETIMEDOUT ||
        e instanceof TopLevelOAuth2.TimeoutError ||
        e instanceof TopLevelOAuth2.ConnectionError
      ) {
        return await this.failBang("timeout", e);
      } else if (e instanceof SocketError) {
        return await this.failBang("failed-to-connect", e);
      }
      throw e;
    }
  }

  /** @internal */
  protected async isCsrfDetected(): Promise<boolean> {
    if (rtest(this.options.providerIgnoresState)) return false;

    const state = rbObjAsString((this.request().params as Params)["state"]);
    return (
      state === "" ||
      !this.secureCompare(state, rbObjAsString(fetch<unknown>(await this.storedSignIn(), "state")))
    );
  }

  /** @internal */
  protected async storeSignIn(state: string, redirectUri: unknown): Promise<void> {
    if (state === "") return;

    const signIn: Params = { redirect_uri: redirectUri };
    if (rtest(this.options.pkce))
      signIn["pkce_verifier"] = await fetch(this.session() as never, "omniauth.pkce.verifier");
    const signIns = await this.storedSignIns();
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- signIns may be a Hash (Map), which hashDelete dispatches
    hashDelete(signIns, state);
    hashAset(signIns, state, signIn);
    await hashAset(
      this.session(),
      "omniauth.oauth2",
      Object.fromEntries((toA(signIns) as [string, Params][]).slice(-OAuth2.MAX_STORED_SIGN_INS)),
    );
  }

  /** @internal */
  protected async storedSignIn(): Promise<Params> {
    return (this._storedSignIn ??= await (async () => {
      const fallback: Params = {
        state: await hashDelete(this.session(), "omniauth.state"),
        redirect_uri: await hashDelete(this.session(), "omniauth.redirect_uri"),
      };
      const state = (this.request().params as Params)["state"];
      const signIns = await this.storedSignIns();
      let key: string | undefined;
      if (typeof state === "string")
        // eslint-disable-next-line blazetrails/ruby-compat-native-required -- hash may be a Hash or Mash (Map), which keys dispatches
        key = keys<string>(signIns).find((stored) => this.secureCompare(stored, state));
      const signIn = key === undefined ? null : hashDelete(signIns, key);
      if (rtest(signIn)) {
        await hashAset(this.session(), "omniauth.oauth2", signIns);
        // eslint-disable-next-line blazetrails/ruby-compat-native-required -- either side may be a Hash or Mash (Map), which merge dispatches
        return merge(signIn, { state: key });
      } else {
        return fallback;
      }
    })());
  }

  /** @internal */
  protected async storedSignIns(): Promise<SignIns> {
    const signIns = await hashAref(this.session(), "omniauth.oauth2");
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- hash may be a Hash or Mash (Map), which dup dispatches
    return isPlainHash(signIns) || signIns instanceof Hash ? dup(signIns as SignIns) : {};
  }

  /** @internal */
  protected async pkceAuthorizeParams(): Promise<Params> {
    if (!rtest(this.options.pkce)) return {};

    const verifier = SecureRandom.urlsafeBase64(32);
    await hashAset(this.session(), "omniauth.pkce.verifier", verifier);

    const pkceOptions = this.options.pkceOptions as Options;
    return {
      code_challenge: await rbProcCall(pkceOptions.fetch("codeChallenge"), verifier),
      code_challenge_method: pkceOptions.fetch("codeChallengeMethod"),
    };
  }

  /** @internal */
  protected async pkceTokenParams(): Promise<Params> {
    if (!rtest(this.options.pkce)) return {};

    const verifier = await hashDelete(this.session(), "omniauth.pkce.verifier");
    const storedSignIn = await this.storedSignIn();
    return {
      code_verifier: fetch(storedSignIn, "pkce_verifier", verifier),
    };
  }

  /** @internal */
  protected async fetchAccessToken(): Promise<AccessToken> {
    const token = await this.buildAccessToken();
    if (token == null) throw new CallbackError("invalid-credentials", "No access token");
    return token.isExpired() ? await token.refreshBang() : token;
  }

  /**
   * @internal
   * @missingRailsArgs to_hash — PERMANENT
   */
  protected async buildAccessToken(): Promise<AccessToken | null> {
    const verifier = ((this.request().params as Params)["code"] ?? null) as string | null;
    const redirectUri = fetch(await this.storedSignIn(), "redirect_uri") ?? this.callbackUrl();
    return await this.client()
      .authCode()
      .getToken(
        verifier,
        merge({ redirect_uri: redirectUri }, (await this.tokenParams()).toHash() as never),
        this.deepSymbolize(this.options.authTokenParams as object),
      );
  }

  /** @internal */
  protected deepSymbolize(options: object): Params {
    const hash: Params = {};
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- options is a Mash (Map), which eachPair dispatches
    eachPair(options as Params, (key, value) => {
      hash[key] =
        isPlainHash(value) || value instanceof Hash ? this.deepSymbolize(value as object) : value;
    });
    return hash;
  }

  /** @internal */
  protected async optionsFor(option: string): Promise<Params> {
    const hash: Params = {};
    for (const key of (this.options.get(`${option}Options`) as string[]).filter((key) =>
      rtest(this.options.get(key)),
    )) {
      if (rbObjRespondTo(this.options.fetch(key), "call")) {
        hash[key] = await rbProcCall(this.options.fetch(key), this.env);
      } else {
        hash[key] = this.options.fetch(key);
      }
    }
    return hash;
  }

  /** @internal */
  protected secureCompare(stringA: string, stringB: string): boolean {
    return Utils.secureCompare(stringA, stringB);
  }
}

include(OAuth2, Strategy);
OAuth2.args(["clientId", "clientSecret"]);

OAuth2.option("clientId", null);
OAuth2.option("clientSecret", null);
OAuth2.option("clientOptions", {});
OAuth2.option("authorizeParams", {});
OAuth2.option("authorizeOptions", ["scope", "state"]);
OAuth2.option("tokenParams", {});
OAuth2.option("tokenOptions", []);
OAuth2.option("authTokenParams", {});
OAuth2.option("providerIgnoresState", false);
OAuth2.option("pkce", false);
OAuth2.option("pkceOptions", {
  codeChallenge: (verifier: string) =>
    Base64.urlsafeEncode64(Digest.SHA256.digest(verifier), { padding: false }),
  codeChallengeMethod: "S256",
});

OAuth2.credentials(async function () {
  const accessToken = this.accessToken!;
  const hash: Params = { token: accessToken.token };
  if (rtest(accessToken.refreshToken)) hash["refreshToken"] = accessToken.refreshToken;
  if (accessToken.isExpires()) hash["expiresAt"] = accessToken.expiresAt;
  hash["expires"] = accessToken.isExpires();
  return hash;
});

type OAuth2Strategy = typeof OAuth2;

declare module "@blazetrails/omniauth/omniauth.js" {
  namespace Strategies {
    let OAuth2: OAuth2Strategy;
  }
}

Strategies.OAuth2 = OAuth2;

OmniAuth.config().addCamelization("oauth2", "OAuth2");

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => OAuth2, null, "OmniAuth::Strategies::OAuth2"],
  [() => CallbackError, null, "OmniAuth::Strategies::OAuth2::CallbackError"],
]);
