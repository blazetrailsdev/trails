import { JWK as JWTJWKSeat, JWT as JWTSeat } from "../namespaces.js";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import { rbInspect, rbModName } from "@blazetrails/ruby-compat/object";
import { JWKError } from "../error.js";
import { JWA } from "../jwa.js";
import { None } from "../jwa/none.js";
import type { SigningAlgorithm } from "../jwa/signing-algorithm.js";
import type { Container } from "../configuration/container.js";
import type { KidGenerator } from "../configuration/jwk-configuration.js";

export interface KeyBaseOptions {
  kidGenerator?: KidGenerator | null;
  [key: string]: unknown;
}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging */
export class KeyBase {
  readonly parameters: Record<string, unknown>;

  constructor(options: KeyBaseOptions | null, params: Record<string, unknown> = {}) {
    options ??= {};

    this.parameters = { ...params };

    const kidGenerator = this.parameters.kidGenerator as KidGenerator | null | undefined;
    delete this.parameters.kidGenerator;
    options.kidGenerator ??= kidGenerator;

    const generator =
      options.kidGenerator ??
      (JWTSeat as unknown as { configuration(): Container }).configuration().jwk.kidGenerator;
    const kid = this.get("kid");
    if (kid == null || kid === false) {
      this.set(
        "kid",
        new (generator as new (jwk: KeyBase) => { generate(): string })(this).generate(),
      );
    }
  }

  kid(): unknown {
    return this.get("kid");
  }

  hash(): number {
    return rbHash(this.get("kid"));
  }

  get(key: string): unknown {
    return this.parameters[key];
  }

  set(key: string, value: unknown): void {
    this.parameters[key] = value;
  }

  equals(other: unknown): boolean {
    return other instanceof KeyBase && this.get("kid") === other.get("kid");
  }

  verify(kwargs: Record<string, unknown>): boolean {
    return this.jwa.verify({ ...kwargs, verificationKey: this.verifyKey() });
  }

  sign(kwargs: Record<string, unknown>): Uint8Array | string {
    return this.jwa.sign({ ...kwargs, signingKey: this.signingKey() });
  }

  inspect(): string {
    return `#<${rbModName(this.constructor)} public_export=${rbInspect(this.export())}>`;
  }

  eql(other: unknown): boolean {
    return this.equals(other);
  }

  compare(other: unknown): number | null {
    if (!(other instanceof KeyBase)) return null;

    const a = this.get("kid") as string;
    const b = other.get("kid") as string;
    return a < b ? -1 : a > b ? 1 : 0;
  }

  get jwa(): SigningAlgorithm {
    if (this.get("alg") == null || this.get("alg") === false) {
      throw new JWKError('Could not resolve the JWA, the "alg" parameter is missing');
    }

    const jwa = JWA.resolve(this.get("alg") as string);
    if (jwa instanceof None) throw new JWKError("none algorithm usage not supported via JWK");
    return jwa;
  }
}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging */
export interface KeyBase {
  export(options?: { includePrivate?: boolean }): Record<string, unknown>;
  verifyKey(): unknown;
  signingKey(): unknown;
  keyDigest(): string;
  members(): Record<string, unknown>;
}

JWTJWKSeat.KeyBase = KeyBase;
