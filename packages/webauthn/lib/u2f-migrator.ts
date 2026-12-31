import { constSet } from "@blazetrails/ruby-compat/include";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { ATTESTATION_TYPE_BASIC_OR_ATTCA } from "./attestation-statement/base.js";
import { PublicKey } from "./attestation-statement/fido-u2f/public-key.js";
import {
  AttestedCredentialData,
  Credential,
} from "./authenticator-data/attested-credential-data.js";
import { COSE } from "./cose.js";
import { Encoders } from "./encoders.js";
import { AuthenticatorData } from "./fake-authenticator/authenticator-data.js";
import "./fake-client.js";
import { WebAuthn } from "./namespaces.js";

type EC2 = InstanceType<typeof COSE.Key.EC2>;
type Certificate = InstanceType<typeof OpenSSL.X509.Certificate>;

export class U2fMigrator {
  private readonly _appId: string | { toString(): string };
  private readonly _certificate: string;
  private readonly _keyHandle: string;
  private readonly _publicKey: string;
  private readonly _counter: number;
  private _authenticatorData?: AuthenticatorData;
  private _credential?: Credential;
  private _attestationTrustPath?: Certificate[];

  constructor({
    appId,
    certificate,
    keyHandle,
    publicKey,
    counter,
  }: {
    appId: string | { toString(): string };
    certificate: string;
    keyHandle: string;
    publicKey: string;
    counter: number;
  }) {
    this._appId = appId;
    this._certificate = certificate;
    this._keyHandle = keyHandle;
    this._publicKey = publicKey;
    this._counter = counter;
  }

  authenticatorData(): AuthenticatorData {
    return (this._authenticatorData ??= new AuthenticatorData({
      rpIdHash: OpenSSL.Digest.SHA256.digest(this._appId.toString()),
      credential: {
        id: this.credentialId(),
        publicKey: this.credentialCoseKey(),
      },
      signCount: this._counter,
      userPresent: true,
      userVerified: false,
      aaguid: AttestedCredentialData.ZEROED_AAGUID,
    }));
  }

  credential(): Credential {
    if (this._credential === undefined) {
      const hash = this.authenticatorData()["credential"]!;
      this._credential = new Credential({
        id: hash.id,
        publicKey: (hash.publicKey as EC2).serialize(),
      });
    }
    return this._credential;
  }

  attestationType(): string {
    return ATTESTATION_TYPE_BASIC_OR_ATTCA;
  }

  attestationTrustPath(): Certificate[] {
    return (this._attestationTrustPath ??= [
      new OpenSSL.X509.Certificate(Encoders.Base64Encoder.decode(this._certificate)),
    ]);
  }

  /** @internal */
  private credentialId(): Uint8Array {
    return Encoders.Base64UrlEncoder.decode(this._keyHandle);
  }

  /** @internal */
  private credentialCoseKey(): EC2 {
    const decodedPublicKey = Encoders.Base64Encoder.decode(this._publicKey);
    if (PublicKey.isUncompressedPoint(decodedPublicKey)) {
      return new COSE.Key.EC2({
        alg: COSE.Algorithm.byName("ES256")!.id,
        crv: 1,
        x: decodedPublicKey.slice(1, 33),
        y: decodedPublicKey.slice(33),
      });
    } else {
      throw new RuntimeError("expected U2F public key to be in uncompressed point format");
    }
  }
}

constSet(WebAuthn, "U2fMigrator", U2fMigrator);
