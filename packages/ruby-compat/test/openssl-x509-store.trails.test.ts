import { describe, expect, it } from "vitest";
import { OpenSSL } from "../lib/openssl.js";

const X509 = OpenSSL.X509;
const HOUR = 3600 * 1000;

function generateCert(
  subject: string,
  key: InstanceType<typeof OpenSSL.PKey.RSA>,
  serial: number,
  issuer: InstanceType<typeof X509.Certificate> | null,
  notAfter: Date = new Date(Date.now() + HOUR),
) {
  const cert = new X509.Certificate();
  cert.version = 2;
  cert.serial = serial;
  cert.subject = X509.Name.parse(subject);
  cert.issuer = (issuer ?? cert).subject;
  cert.publicKey = key.publicKey;
  cert.notBefore = new Date(Date.now() - HOUR);
  cert.notAfter = notAfter;
  return cert;
}

function issueCrl(
  revocations: number[],
  issuer: InstanceType<typeof X509.Certificate>,
  issuerKey: InstanceType<typeof OpenSSL.PKey.RSA>,
  nextUpdate: Date = new Date(Date.now() + HOUR),
) {
  const crl = new X509.CRL();
  crl.issuer = issuer.subject;
  crl.version = 1;
  crl.lastUpdate = new Date(Date.now() - HOUR);
  crl.nextUpdate = nextUpdate;
  for (const serial of revocations) {
    const revoked = new X509.Revoked();
    revoked.serial = serial;
    revoked.time = new Date(Date.now() - 60 * 1000);
    crl.addRevoked(revoked);
  }
  crl.addExtension(new X509.Extension("crlNumber", new OpenSSL.ASN1.Integer(new OpenSSL.BN(1n))));
  return crl.sign(issuerKey, "sha256");
}

describe("OpenSSL::X509::Store", () => {
  const rootKey = new OpenSSL.PKey.RSA(2048);
  const leafKey = new OpenSSL.PKey.RSA(2048);
  const root = generateCert("/DC=org/DC=fake-ca/CN=Fake CA", rootKey, 1, null);
  root.addExtension(
    new X509.ExtensionFactory().createExtension("basicConstraints", "CA:TRUE", true),
  );
  root.sign(rootKey, OpenSSL.Digest.SHA256);

  function leaf(notAfter?: Date, signer = rootKey) {
    const cert = generateCert("/DC=org/DC=fake/CN=Fake", leafKey, 2, root, notAfter);
    cert.sign(signer, OpenSSL.Digest.SHA256);
    return new X509.Certificate(cert.toDer());
  }

  function store(
    roots: InstanceType<typeof X509.Certificate>[],
    crls = [issueCrl([], root, rootKey)],
  ) {
    const s = new X509.Store();
    s.purpose = X509.PURPOSE_ANY;
    s.flags = X509.V_FLAG_CRL_CHECK | X509.V_FLAG_CRL_CHECK_ALL;
    for (const cert of roots) s.addCert(cert);
    for (const crl of crls) s.addCrl(crl);
    return s;
  }

  it("verifies a chain to a trusted root", () => {
    const s = store([root]);
    const cert = leaf();
    expect(s.verify(cert)).toBe(true);
    expect(s.error).toBe(X509.V_OK);
    expect(s.errorString).toBe("ok");
    expect(s.chain).toEqual([cert, root]);
  });

  it("reads back a DER certificate's fields", () => {
    const cert = leaf();
    expect(cert.subject.toString()).toBe("/DC=org/DC=fake/CN=Fake");
    expect(cert.issuer.toString()).toBe("/DC=org/DC=fake-ca/CN=Fake CA");
    expect(cert.serial).toBe(2);
    expect(cert.publicKey!.toDer()).toEqual(leafKey.publicKey.toDer());
    expect(cert.verify(rootKey)).toBe(true);
  });

  it("raises CertificateError for bytes that are not a certificate", () => {
    expect(
      () => new X509.Certificate(new TextEncoder().encode("this is not a certificate")),
    ).toThrow(X509.CertificateError);
  });

  it("reports an expired leaf", () => {
    const ctx = new X509.StoreContext(store([root]), leaf(new Date(Date.now() - HOUR)));
    expect(ctx.verify()).toBe(false);
    expect(ctx.errorString).toBe("certificate has expired");
    expect(ctx.currentCert!.subject.toString()).toBe("/DC=org/DC=fake/CN=Fake");
  });

  it("reports a leaf signed by another key", () => {
    const ctx = new X509.StoreContext(store([root]), leaf(undefined, new OpenSSL.PKey.RSA(2048)));
    expect(ctx.verify()).toBe(false);
    expect(ctx.errorString).toBe("certificate signature failure");
  });

  it("reports a revoked leaf", () => {
    const ctx = new X509.StoreContext(store([root], [issueCrl([2], root, rootKey)]), leaf());
    expect(ctx.verify()).toBe(false);
    expect(ctx.error).toBe(X509.V_ERR_CERT_REVOKED);
    expect(ctx.errorString).toBe("certificate revoked");
  });

  it("reports a missing root", () => {
    const ctx = new X509.StoreContext(store([]), leaf(), []);
    expect(ctx.verify()).toBe(false);
    expect(ctx.errorString).toBe("unable to get local issuer certificate");
    expect(ctx.currentCert!.subject.toString()).toBe("/DC=org/DC=fake/CN=Fake");
  });

  it("reports CRL failures", () => {
    const expired = issueCrl([], root, rootKey, new Date(Date.now() - 60 * 1000));
    expect(store([root], [expired]).verify(leaf())).toBe(false);
    const forged = issueCrl([], root, new OpenSSL.PKey.RSA(2048));
    const s = store([root], [forged]);
    s.verify(leaf());
    expect(s.errorString).toBe("CRL signature failure");
    const none = store([root], []);
    none.verify(leaf());
    expect(none.errorString).toBe("unable to get certificate CRL");
  });

  it("round-trips a CRL through DER", () => {
    const crl = new X509.CRL(issueCrl([2], root, rootKey).toDer());
    expect(crl.issuer.toString()).toBe("/DC=org/DC=fake-ca/CN=Fake CA");
    expect(crl.revoked.map((r) => r.serial)).toEqual([2]);
    expect(crl.verify(rootKey)).toBe(true);
  });
});
