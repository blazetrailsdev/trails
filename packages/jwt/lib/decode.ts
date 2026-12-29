import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { JWT as JWTSeat } from "./namespaces.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { rtest } from "@blazetrails/ruby-compat/object";
import { strCount } from "@blazetrails/ruby-compat/string/tr";
import { DecodeVerifier } from "./claims/decode-verifier.js";
import { EncodedToken } from "./encoded-token.js";
import { IncorrectAlgorithm, MalformedTokenError, SignatureError } from "./error.js";
import { JWA } from "./jwa.js";
import type { SigningAlgorithm } from "./jwa/signing-algorithm.js";
import { KeyFinder } from "./jwk/key-finder.js";
import { X5cKeyFinder } from "./x5c-key-finder.js";

type Options = Record<string, unknown>;
type Segments = [payload: unknown, header: Record<string, unknown>];
type Keyfinder = (header: Record<string, unknown>, payload?: unknown) => unknown;

export class Decode {
  static readonly ALGORITHM_KEYS: readonly string[] = Object.freeze(["algorithm", "algorithms"]);

  /** @internal */
  private token: EncodedToken;
  /** @internal */
  private _key: unknown;
  /** @internal */
  private _options: Options;
  /** @internal */
  private _verify: unknown;
  /** @internal */
  private _keyfinder: Keyfinder | null;
  /** @internal */
  private _allowedAndValidAlgorithms?: SigningAlgorithm[];
  /** @internal */
  private _allowedAlgorithms?: SigningAlgorithm[];

  constructor(
    jwt: string | false | null | undefined,
    key: unknown,
    verify: unknown,
    options: Options,
    keyfinder: Keyfinder | null = null,
  ) {
    if (jwt == null || jwt === false) throw new MalformedTokenError("Nil JSON web token");

    this.token = new EncodedToken(jwt);
    this._key = key;
    this._options = options;
    this._verify = verify;
    this._keyfinder = keyfinder;
  }

  decodeSegments(): Segments | Promise<Segments> {
    this.validateSegmentCountBang();
    if (rtest(this._verify)) {
      const verify = (): Segments => {
        this.verifySignature();
        DecodeVerifier.verifyBang(this.token.unverifiedPayload, this._options);
        return [this.token.unverifiedPayload, this.token.header];
      };

      this.verifyAlgo();
      const pending = this.setKey();
      return pending instanceof Promise ? pending.then(verify) : verify();
    }

    return [this.token.unverifiedPayload, this.token.header];
  }

  /** @internal */
  private verifySignature(): void {
    if (this.isNoneAlgorithm()) return;

    if (!rtest(this._key)) throw new SignatureError("No verification key available");

    this.token.verifySignatureBang({ algorithm: this.allowedAndValidAlgorithms(), key: this._key });
  }

  /** @internal */
  private verifyAlgo(): void {
    if (this.allowedAlgorithms().length === 0) {
      throw new IncorrectAlgorithm("An algorithm must be specified");
    }
    if (!rtest(this.algInHeader())) throw new IncorrectAlgorithm("Token is missing alg header");
    if (this.allowedAndValidAlgorithms().length === 0) {
      throw new IncorrectAlgorithm("Expected a different algorithm");
    }
  }

  /** @internal */
  private setKey(): void | Promise<void> {
    const setX5cKey = (): void => {
      const x5cOptions = this._options.x5c as Options | null | undefined;
      if (!rtest(x5cOptions)) return;

      this._key = new X5cKeyFinder(
        x5cOptions.rootCertificates as ConstructorParameters<typeof X5cKeyFinder>[0],
        x5cOptions.crls as ConstructorParameters<typeof X5cKeyFinder>[1],
      ).from(this.token.header["x5c"]);
    };

    if (this._keyfinder != null) this._key = this.findKey(this._keyfinder);
    if (rtest(this._options.jwks)) {
      const key = new KeyFinder({
        jwks: this._options.jwks,
        allowNilKid: this._options.allowNilKid as boolean | undefined,
        keyFields: this._options.keyFields as string[] | undefined,
      }).call(this.token);
      if (key instanceof Promise) {
        return key.then((resolved: unknown) => {
          this._key = resolved;
          setX5cKey();
        });
      }
      this._key = key;
    }

    setX5cKey();
  }

  /** @internal */
  private allowedAndValidAlgorithms(): SigningAlgorithm[] {
    return (this._allowedAndValidAlgorithms ??= this.allowedAlgorithms().filter((alg) =>
      alg.isValidAlg(this.algInHeader() as string),
    ));
  }

  /** @internal */
  private givenAlgorithms(): unknown[] {
    const algKey = Decode.ALGORITHM_KEYS.find((key) => rtest(this._options[key]));
    return rbFArray(this._options[algKey as string]);
  }

  /** @internal */
  private allowedAlgorithms(): SigningAlgorithm[] {
    return (this._allowedAlgorithms ??= this.resolveAllowedAlgorithms());
  }

  /** @internal */
  private resolveAllowedAlgorithms(): SigningAlgorithm[] {
    return this.givenAlgorithms().map((alg) => JWA.resolve(alg));
  }

  /**
   * @internal
   * @inventedArm if — PERMANENT
   */
  private findKey(keyfinder: Keyfinder): unknown {
    const key =
      keyfinder.length === 2
        ? keyfinder(this.token.header, this.token.unverifiedPayload)
        : keyfinder(this.token.header);
    if (rbFArray(key).some((k) => typeof (k as PromiseLike<unknown> | null)?.then === "function")) {
      Promise.all(rbFArray(key)).catch((e) => warn(`[jwt] keyfinder promise rejected: ${e}`));
      throw new ArgumentError("keyfinder must return the key, not a Promise");
    }
    if (rtest(key) && rbFArray(key).length !== 0) return key;

    throw new SignatureError("No verification key available");
  }

  /** @internal */
  private validateSegmentCountBang(): void {
    const segmentCount = strCount(this.token.jwt, ["."]) + 1;
    if (segmentCount === 3) return;
    if (!rtest(this._verify) && segmentCount === 2) return;
    if (segmentCount === 2 && this.isNoneAlgorithm()) return;

    throw new MalformedTokenError("Not enough or too many segments");
  }

  /** @internal */
  private isNoneAlgorithm(): boolean {
    return this.algInHeader() === "none";
  }

  /** @internal */
  private algInHeader(): unknown {
    return this.token.header["alg"];
  }
}

JWTSeat.Decode = Decode;
