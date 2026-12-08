import { JWT as JWTSeat } from "./namespaces.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { Base64 } from "./base64.js";
import { MalformedTokenError, VerificationError } from "./error.js";

type Certificate = InstanceType<typeof OpenSSL.X509.Certificate>;
type CRL = InstanceType<typeof OpenSSL.X509.CRL>;
type Store = InstanceType<typeof OpenSSL.X509.Store>;

export class X5cKeyFinder {
  /** @internal */
  private _store: Store;

  constructor(rootCertificates: Certificate[] | null | undefined, crls: CRL[] | null = null) {
    if (rootCertificates == null || (rootCertificates as unknown) === false)
      throw new ArgumentError("Root certificates must be specified");

    this._store = this.buildStore(rootCertificates, crls);
  }

  from(x5cHeaderOrCertificates: unknown): unknown {
    const [signingCertificate, ...certificateChain] =
      this.parseCertificates(x5cHeaderOrCertificates);
    const storeContext = new OpenSSL.X509.StoreContext(
      this._store,
      signingCertificate,
      certificateChain,
    );

    if (storeContext.verify()) {
      return signingCertificate.publicKey;
    } else {
      let error = `Certificate verification failed: ${storeContext.errorString}.`;
      const currentCert = storeContext.currentCert;
      if (currentCert != null) {
        error = `${error} Certificate subject: ${currentCert.subject}.`;
      }

      throw new VerificationError(error);
    }
  }

  /** @internal */
  private buildStore(rootCertificates: Certificate[], crls: CRL[] | null): Store {
    const store = new OpenSSL.X509.Store();
    store.purpose = OpenSSL.X509.PURPOSE_ANY;
    store.flags = OpenSSL.X509.V_FLAG_CRL_CHECK | OpenSSL.X509.V_FLAG_CRL_CHECK_ALL;
    rootCertificates.forEach((certificate) => store.addCert(certificate));
    crls?.forEach((crl) => store.addCrl(crl));
    return store;
  }

  /** @internal */
  private parseCertificates(x5cHeaderOrCertificates: unknown): Certificate[] {
    try {
      if (!(Array.isArray(x5cHeaderOrCertificates) && x5cHeaderOrCertificates.length !== 0)) {
        throw new MalformedTokenError("Invalid x5c header parameter");
      }

      if (x5cHeaderOrCertificates.every((c) => c instanceof OpenSSL.X509.Certificate)) {
        return x5cHeaderOrCertificates;
      } else if (x5cHeaderOrCertificates.every((c) => typeof c === "string")) {
        return x5cHeaderOrCertificates.map(
          (encoded) => new OpenSSL.X509.Certificate(Base64.urlDecode(encoded)),
        );
      } else {
        throw new MalformedTokenError("Invalid x5c header parameter");
      }
    } catch (e) {
      if (!(e instanceof OpenSSL.X509.CertificateError)) throw e;

      throw new MalformedTokenError(`Invalid x5c certificate: ${e.message}`);
    }
  }
}

JWTSeat.X5cKeyFinder = X5cKeyFinder;
