import type { ActionDispatch } from "@blazetrails/actionpack";
import {
  cattrAccessor,
  isBlank,
  isPresent,
  minutes,
  type CacheStore,
  type Duration,
} from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { EncodingError } from "@blazetrails/ruby-compat/encoding-error";
import { constSet } from "@blazetrails/ruby-compat/include";
import { JSON } from "@blazetrails/ruby-compat/json";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { Trails } from "@blazetrails/trailties";
import { WebAuthn, type Encoder } from "@blazetrails/webauthn";
import { Devise, type ChallengePurpose, type ChallengeStore } from "../../namespaces.js";
import {
  PublicKeyCredentialParam,
  type PublicKeyCredentialJSON,
} from "../public-key-credential-param.js";

type Request = InstanceType<typeof ActionDispatch.Request>;

export class Cache implements ChallengeStore {
  declare static cache: CacheStore | null;
  declare static expiresIn: Duration;
  declare cache: CacheStore | null;
  declare expiresIn: Duration;

  static {
    cattrAccessor.call(this, "cache");
    cattrAccessor.call(this, "expiresIn", { default: minutes(5) });
  }

  /** @internal */
  private readonly _request: Pick<Request, "params">;
  /** @internal */
  private _challenge?: string | null;
  /** @internal */
  private _credential?: PublicKeyCredentialJSON | null;

  constructor(request: Pick<Request, "params">) {
    this._request = request;
  }

  async write(purpose: ChallengePurpose, challenge: string): Promise<boolean> {
    return await this.store().write(this.key(purpose, challenge), true, {
      expiresIn: this.expiresIn,
    });
  }

  async isPending(purpose: ChallengePurpose): Promise<boolean> {
    return (
      isPresent(this.challenge()) &&
      (await this.store().isExist(this.key(purpose, this.challenge()!)))
    );
  }

  async consume(purpose: ChallengePurpose): Promise<string | null> {
    if (isBlank(this.challenge())) return null;
    if (!(await this.store().isExist(this.key(purpose, this.challenge()!)))) return null;
    if (!(await this.store().delete(this.key(purpose, this.challenge()!)))) return null;

    return this.challenge();
  }

  /** @internal */
  private store(): CacheStore {
    return this.cache ?? Trails.cache!;
  }

  /** @internal */
  private key(purpose: ChallengePurpose, challenge: string): string {
    return `devise_webauthn:challenge:${purpose}:${Digest.SHA256.hexdigest(challenge)}`;
  }

  /** @internal */
  private challenge(): string | null {
    if (this._challenge !== undefined) return this._challenge;

    try {
      const credential = this.credential();
      const clientDataJson = credential != null ? credential.response.clientDataJSON : null;
      const clientData =
        typeof clientDataJson === "string"
          ? new WebAuthn.ClientData(this.encoder().decode(clientDataJson))
          : null;
      this._challenge = clientData ? this.encoder().encode(clientData.challenge()) : null;
    } catch (e) {
      if (!(
        e instanceof JSON.ParserError ||
        e instanceof ArgumentError ||
        e instanceof TypeError ||
        e instanceof EncodingError ||
        e instanceof NoMethodError ||
        e instanceof globalThis.TypeError
      ))
        throw e;
      this._challenge = null;
    }
    return this._challenge;
  }

  /** @internal */
  private credential(): PublicKeyCredentialJSON | null {
    return (this._credential ??= PublicKeyCredentialParam.parse(
      this._request.params["publicKeyCredential"],
    ));
  }

  /** @internal */
  private encoder(): Encoder {
    return WebAuthn.configuration().encoder;
  }
}

constSet(Devise.Webauthn.ChallengeStores, "Cache", Cache);
