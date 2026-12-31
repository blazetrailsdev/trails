import { describe, expect, it } from "vitest";
import { OpenSSL } from "../lib/openssl.js";

const X509 = OpenSSL.X509;
const HOUR = 3600 * 1000;
const hex = (bytes: Uint8Array): string =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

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
    expect(cert.serial.toI()).toBe(2n);
    expect(cert.publicKey!.publicToDer()).toEqual(leafKey.publicKey.toDer());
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

  it("builds a CRL distribution point from a config section and a CRLReason revocation", async () => {
    const ef = new X509.ExtensionFactory();
    ef.config = await OpenSSL.Config.parse(`    [crlDistPts]
    URI.1 = http://www.example.com/crl
`);
    const ext = ef.createExtension("crlDistributionPoints", "@crlDistPts");
    expect(hex(ext._value)).toBe(
      "30223020a01ea01c861a687474703a2f2f7777772e6578616d706c652e636f6d2f63726c",
    );
    const reason = new X509.Extension("CRLReason", new OpenSSL.ASN1.Enumerated(1));
    expect(hex(reason.toDer())).toBe("300a0603551d1504030a0101");
    const revoked = new X509.Revoked();
    revoked.serial = 2;
    revoked.time = new Date();
    revoked.addExtension(reason);
    const crl = issueCrl([], root, rootKey);
    crl.addRevoked(revoked);
    crl.sign(rootKey, "sha256");
    const cert = generateCert("/DC=org/DC=fake/CN=Fake", leafKey, 2, root);
    cert.addExtension(ext);
    cert.sign(rootKey, "sha256");
    const ctx = new X509.StoreContext(store([root], [crl]), new X509.Certificate(cert.toDer()));
    expect(ctx.verify()).toBe(false);
    expect(ctx.error).toBe(X509.V_ERR_CERT_REVOKED);
  });

  it("builds an inline crlDistributionPoints value and raises ExtensionError for an empty one", async () => {
    const ef = new X509.ExtensionFactory();
    expect(hex(ef.createExtension("crlDistributionPoints", "URI : http://a/c")._value)).toBe(
      "30123010a00ea00c860a687474703a2f2f612f63",
    );
    expect(hex(ef.createExtension("crlDistributionPoints", "DNS:x", true)._value)).toBe(
      "30093007a005a003820178",
    );
    expect(() => ef.createExtension("crlDistributionPoints", "@s")).toThrow(
      "crlDistributionPoints = @s: error in extension (name=crlDistributionPoints, value=@s)",
    );
    expect(() => ef.createExtension("crlDistributionPoints", "URI:")).toThrow(X509.ExtensionError);
    expect(() => ef.createExtension("crlDistributionPoints", "constructor:x")).toThrow(
      X509.ExtensionError,
    );
    expect(new X509.ExtensionError("x")).toBeInstanceOf(OpenSSL.OpenSSLError);
    const hostTls = Object.assign(new Error("tls"), { code: "ERR_TLS_CERT_ALTNAME_INVALID" });
    expect(hostTls).toBeInstanceOf(OpenSSL.SSL.SSLError);
    expect(hostTls).toBeInstanceOf(OpenSSL.OpenSSLError);
    expect(hostTls).not.toBeInstanceOf(X509.ExtensionError);
    expect(() => ef.createExtension("crlDistributionPoints", "foo:x", true)).toThrow(
      "crlDistributionPoints = critical,foo:x: error in extension (name=crlDistributionPoints, value=foo:x)",
    );
    ef.config = await OpenSSL.Config.parse("[e]\n");
    expect(() => ef.createExtension("crlDistributionPoints", "@e")).toThrow(X509.ExtensionError);
    expect(() => ef.createExtension("crlDistributionPoints", "@missing")).toThrow(
      X509.ExtensionError,
    );
  });

  it("parses Config section headers and raises ConfigError on malformed lines", async () => {
    expect((await OpenSSL.Config.parse("[a  b]\nx=1\n")).sections).toEqual(["default", "a  b"]);
    await expect(OpenSSL.Config.parse("[third\n")).rejects.toThrow(
      "error in line 1: missing close square bracket (line 1)",
    );
    await expect(OpenSSL.Config.parse("f o = x\n")).rejects.toThrow(
      "error in line 1: missing equal sign (HERE-->o = xline 1)",
    );
    expect((await OpenSSL.Config.parse('k = "v"\n')).getValue("", "k")).toBe("v");
    expect((await OpenSSL.Config.parse("a = `x`\n")).getValue("", "a")).toBe("x");
    await expect(OpenSSL.Config.parse(".pragma abspath:true\n.include rel\n")).rejects.toThrow(
      "error in line 2: relative path (line 2)",
    );
    await expect(OpenSSL.Config.parse(".pragma abspath:maybe\n")).rejects.toThrow(
      "error in line 1: invalid pragma (line 1)",
    );
    expect((await OpenSSL.Config.parse(".include /no/such/path\nk = v\n")).getValue("", "k")).toBe(
      "v",
    );
    expect((await OpenSSL.Config.parse(".foo = 1\n")).getValue("", ".foo")).toBe("1");
    expect((await OpenSSL.Config.parse(".pragma abspath : on\nk = v\n")).getValue("", "k")).toBe(
      "v",
    );
    await expect(OpenSSL.Config.parse("x=$nope\\")).rejects.toThrow(
      "error in line 2: variable has no value (line 2)",
    );
    expect((await OpenSSL.Config.parse("# c \\\nk = v\nj = w\n")).sections).toEqual(["default"]);
    expect((await OpenSSL.Config.parse("# c \\\nk = v\nj = w\n")).get("default")).toEqual({
      j: "w",
    });
    expect((await OpenSSL.Config.parse("k = a\\\n b\n")).getValue("", "k")).toBe("a b");
    expect((await OpenSSL.Config.parse("file-a = 1 # don't edit\n")).getValue("", "file-a")).toBe(
      "1",
    );
    expect(new OpenSSL.Config().sections).toEqual([]);
    expect((await OpenSSL.Config.parse("__proto__ = x\n")).getValue("", "__proto__")).toBe("x");
    expect(() => new OpenSSL.Config().getValue(null as unknown as string, "HOME")).toThrow(
      "no implicit conversion of nil into String",
    );
    expect(() => new OpenSSL.Config().getValue("", null as unknown as string)).toThrow(
      "no implicit conversion of nil into String",
    );
    expect(() => new OpenSSL.Config().get(null as unknown as string)).toThrow(
      "no implicit conversion of nil into String",
    );
    expect(new OpenSSL.Config().getValue("a", "b")).toBeNull();
    expect(new OpenSSL.ConfigError("x")).toBeInstanceOf(OpenSSL.OpenSSLError);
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
    expect(crl.revoked.map((r) => r.serial.toI())).toEqual([2n]);
    expect(crl.verify(rootKey)).toBe(true);
  });

  it("rejects an end-entity certificate acting as an issuer", () => {
    const issued = generateCert("/CN=Forged", new OpenSSL.PKey.RSA(2048), 3, leaf());
    issued.sign(leafKey, "sha256");
    const ctx = new X509.StoreContext(store([root]), issued, [leaf()]);
    expect(ctx.verify()).toBe(false);
    expect(ctx.errorString).toBe("invalid CA certificate");
  });

  it("requires the chain to reach a self-signed trusted certificate", () => {
    const intermediateKey = new OpenSSL.PKey.RSA(2048);
    const intermediate = generateCert("/CN=Intermediate", intermediateKey, 4, root);
    intermediate.addExtension(
      new X509.ExtensionFactory().createExtension("basicConstraints", "CA:TRUE", true),
    );
    intermediate.sign(rootKey, "sha256");
    const end = generateCert("/CN=End", leafKey, 5, intermediate);
    end.sign(intermediateKey, "sha256");
    const s = new X509.Store();
    s.addCert(intermediate);
    expect(s.verify(end)).toBe(false);
    expect(s.errorString).toBe("unable to get issuer certificate");
  });

  it("treats a re-parsed copy of a trusted root as trusted", () => {
    const s = new X509.Store();
    s.addCert(root);
    expect(s.verify(new X509.Certificate(root.toDer()))).toBe(true);
    expect(s.chain).toHaveLength(1);
  });

  it("prefers a time-valid issuer among roots of the same name", () => {
    const old = generateCert(
      "/DC=org/DC=fake-ca/CN=Fake CA",
      rootKey,
      9,
      null,
      new Date(Date.now() - 60 * 1000),
    );
    old.addExtension(
      new X509.ExtensionFactory().createExtension("basicConstraints", "CA:TRUE", true),
    );
    old.sign(rootKey, "sha256");
    const s = new X509.Store();
    s.addCert(old);
    s.addCert(root);
    expect(s.verify(leaf())).toBe(true);
  });

  it("reads a certificate whose key is EC", () => {
    const ec = OpenSSL.PKey.EC.generate("prime256v1");
    const cert = generateCert("/CN=ec", leafKey, 6, root);
    cert.publicKey = ec;
    cert.sign(rootKey, "sha256");
    const parsed = new X509.Certificate(cert.toDer());
    expect(parsed.publicKey).toBeInstanceOf(OpenSSL.PKey.EC);
    expect(parsed.verify(rootKey)).toBe(true);
  });

  it("verifies sha384 and ECDSA signatures", () => {
    const cert = generateCert("/CN=384", leafKey, 7, root);
    cert.sign(rootKey, "sha384");
    expect(new X509.Certificate(cert.toDer()).verify(rootKey)).toBe(true);
    const ec = OpenSSL.PKey.EC.generate("prime256v1");
    const self = generateCert("/CN=ecself", leafKey, 8, null);
    self.publicKey = ec;
    self.sign(ec, "sha256");
    expect(new X509.Certificate(self.toDer()).verify(ec)).toBe(true);
  });

  it("keeps a 20-byte serial exact", () => {
    const big = (1n << 159n) + 12345n;
    const cert = generateCert("/CN=big", leafKey, 1, root);
    cert.serial = big;
    cert.sign(rootKey, "sha256");
    expect(new X509.Certificate(cert.toDer()).serial.toI()).toBe(big);
  });

  it("renders a name as OpenSSL's oneline form", () => {
    const cert = generateCert("/C=US/ST=CA/L=Here/CN=caf\u00e9", leafKey, 1, root);
    cert.sign(rootKey, "sha256");
    expect(new X509.Certificate(cert.toDer()).subject.toString()).toBe(
      "/C=US/ST=CA/L=Here/CN=caf\\xC3\\xA9",
    );
  });

  it("round-trips CRL and certificate PEM, also held as bytes", () => {
    const crl = issueCrl([2], root, rootKey);
    expect(new X509.CRL(crl.toPem()).revoked[0].serial.toI()).toBe(2n);
    const bundle = rootKey.toPem() + root.toPem();
    expect(new X509.Certificate(bundle).subject.toString()).toBe(root.subject.toString());
    expect(new X509.Certificate(new TextEncoder().encode(root.toPem())).toDer()).toEqual(
      root.toDer(),
    );
  });

  it("accepts a v1 root and a keyCertSign root without basicConstraints", () => {
    for (const ext of [null, "keyCertSign, cRLSign"]) {
      const ca = generateCert("/CN=Bare CA", rootKey, 11, null);
      if (ext === null) ca.version = 0;
      else ca.addExtension(new X509.ExtensionFactory().createExtension("keyUsage", ext));
      ca.sign(rootKey, "sha256");
      const end = generateCert("/CN=End", leafKey, 12, ca);
      end.sign(rootKey, "sha256");
      expect(new X509.Store().addCert(ca).verify(end)).toBe(true);
    }
  });

  it("rejects a CRL from an issuer without cRLSign", () => {
    const ca = generateCert("/CN=Sign CA", rootKey, 13, null);
    ca.addExtension(new X509.ExtensionFactory().createExtension("keyUsage", "keyCertSign"));
    ca.sign(rootKey, "sha256");
    const end = generateCert("/CN=End", leafKey, 14, ca);
    end.sign(rootKey, "sha256");
    const s = store([ca], [issueCrl([], ca, rootKey, new Date(Date.now() - 60 * 1000))]);
    expect(s.verify(end)).toBe(false);
    expect(s.errorString).toBe("key usage does not include CRL signing");
  });

  it("fails closed on a CA carrying nameConstraints and passes a critical crlDistributionPoints", () => {
    const ca = generateCert("/CN=NC CA", rootKey, 15, null);
    ca.addExtension(new X509.ExtensionFactory().createExtension("basicConstraints", "CA:TRUE"));
    ca.addExtension(new X509.Extension("nameConstraints", new Uint8Array([0x30, 0])));
    ca.sign(rootKey, "sha256");
    const end = generateCert("/CN=End", leafKey, 16, ca);
    end.sign(rootKey, "sha256");
    const s = new X509.Store().addCert(ca);
    expect(s.verify(end)).toBe(false);
    expect(s.error).toBe(51);
    expect(s.errorString).toBe("unsupported name constraint type");
    const cdp = generateCert("/CN=CDP", leafKey, 18, root);
    cdp.addExtension(new X509.Extension("crlDistributionPoints", new Uint8Array([0x30, 0]), true));
    cdp.sign(rootKey, "sha256");
    expect(new X509.Store().addCert(root).verify(cdp)).toBe(true);
  });

  it("skips a same-named issuer whose key cannot have made the signature", () => {
    const ec = OpenSSL.PKey.EC.generate("prime256v1");
    const ecRoot = generateCert("/DC=org/DC=fake-ca/CN=Fake CA", leafKey, 17, null);
    ecRoot.publicKey = ec;
    ecRoot.addExtension(new X509.ExtensionFactory().createExtension("basicConstraints", "CA:TRUE"));
    ecRoot.sign(ec, "sha256");
    expect(new X509.Store().addCert(ecRoot).addCert(root).verify(leaf())).toBe(true);
  });

  it("round-trips a notAfter past 2049", () => {
    const cert = generateCert("/CN=far", leafKey, 1, root, new Date(Date.UTC(2060, 0, 1)));
    cert.sign(rootKey, "sha256");
    expect(new X509.Certificate(cert.toDer()).notAfter!.getUTCFullYear()).toBe(2060);
  });

  it("raises ExtensionError for an unknown extension name", () => {
    expect(() => new X509.Extension("noSuchExtension", new Uint8Array([5, 0])).toDer()).toThrow(
      X509.ExtensionError,
    );
  });
});
