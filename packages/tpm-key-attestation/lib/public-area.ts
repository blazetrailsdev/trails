import { constSet } from "@blazetrails/ruby-compat/include";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { concat, uint } from "./bin-data.js";
import { ALG_SHA1, ALG_SHA256 } from "./constants.js";
import { TPM } from "./namespaces.js";
import { TPublic } from "./t-public.js";

export const TPM_TO_OPENSSL_HASH_ALG: Readonly<{ [alg: number]: string }> = Object.freeze({
  [ALG_SHA1]: "SHA1",
  [ALG_SHA256]: "SHA256",
});

constSet(TPM, "TPM_TO_OPENSSL_HASH_ALG", TPM_TO_OPENSSL_HASH_ALG);

export class PublicArea {
  readonly object: Uint8Array;
  private _tPublic?: TPublic;

  constructor(object: Uint8Array) {
    this.object = object;
  }

  name(): Uint8Array {
    return concat(uint(this.nameAlg(), 2), this.nameDigest());
  }

  key(): ReturnType<TPublic["key"]> {
    return this.tPublic().key();
  }

  isEcc(): boolean {
    return this.tPublic().isEcc();
  }

  opensslCurveName(): string | null {
    return this.tPublic().opensslCurveName();
  }

  /** @internal */
  private nameDigest(): Uint8Array {
    return OpenSSL.Digest.digest(TPM_TO_OPENSSL_HASH_ALG[this.nameAlg()], this.object);
  }

  /** @internal */
  private nameAlg(): number {
    return this.tPublic().nameAlg;
  }

  /** @internal */
  private tPublic(): TPublic {
    return (this._tPublic ??= TPublic.deserialize(this.object));
  }
}

TPM.PublicArea = PublicArea;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => PublicArea, null, "TPM::PublicArea"]]);
