import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { beforeAll, describe, expect, it } from "vitest";
import { JWT, MalformedTokenError, VerificationError, X5cKeyFinder } from "../lib/jwt.js";

type RSA = InstanceType<typeof OpenSSL.PKey.RSA>;
type Certificate = InstanceType<typeof OpenSSL.X509.Certificate>;
type CRL = InstanceType<typeof OpenSSL.X509.CRL>;
type Name = InstanceType<typeof OpenSSL.X509.Name>;

const HOUR = 3600 * 1000;

const testPkey = (name: string): RSA =>
  OpenSSL.PKey.read(readFileSync(join(import.meta.dirname, "fixtures", "keys", name), "utf8"));

const generateKey = (): RSA => new OpenSSL.PKey.RSA(2048);

function generateCert(
  subject: Name,
  key: RSA,
  serial: number,
  { issuer = null, notAfter = null }: { issuer?: Certificate | null; notAfter?: Date | null } = {},
): Certificate {
  const cert = new OpenSSL.X509.Certificate();
  issuer ??= cert;
  cert.version = 2;
  cert.serial = serial;
  cert.subject = subject;
  cert.issuer = issuer.subject;
  cert.publicKey = key.publicKey;
  const now = Date.now();
  cert.notBefore = new Date(now - HOUR);
  cert.notAfter = notAfter ?? new Date(now + HOUR);
  return cert;
}

function generateRootCert(rootDn: Name, rootKey: RSA): Certificate {
  const cert = generateCert(rootDn, rootKey, 1);
  const ef = new OpenSSL.X509.ExtensionFactory();
  cert.addExtension(ef.createExtension("basicConstraints", "CA:TRUE", true));
  cert.sign(rootKey, "sha256");
  return cert;
}

function buildRevoked(rserial: number, time: Date, reasonCode: number) {
  const revoked = new OpenSSL.X509.Revoked();
  revoked.serial = rserial;
  revoked.time = time;
  const enumerated = new OpenSSL.ASN1.Enumerated(new OpenSSL.BN(BigInt(reasonCode)));
  const ext = new OpenSSL.X509.Extension("CRLReason", enumerated);
  revoked.addExtension(ext);
  return revoked;
}

function issueCrl(
  revocations: [number, Date, number][],
  {
    issuer,
    issuerKey,
    nextUp = null,
  }: { issuer: Certificate; issuerKey: RSA; nextUp?: Date | null },
): CRL {
  const crl = new OpenSSL.X509.CRL();
  crl.issuer = issuer.subject;
  crl.version = 1;
  const now = Date.now();
  crl.lastUpdate = new Date(now - HOUR);
  crl.nextUpdate = nextUp ?? new Date(now + HOUR);

  for (const [rserial, time, reasonCode] of revocations) {
    const revoked = buildRevoked(rserial, time, reasonCode);
    crl.addRevoked(revoked);
  }

  const crlnum = new OpenSSL.ASN1.Integer(new OpenSSL.BN(1n));
  crl.addExtension(new OpenSSL.X509.Extension("crlNumber", crlnum));

  crl.sign(issuerKey, "sha256");
  return crl;
}

describe("JWT::X5cKeyFinder", () => {
  const rootKey = testPkey("rsa-2048-private.pem");
  const rootDn = OpenSSL.X509.Name.parse("/DC=org/DC=fake-ca/CN=Fake CA");
  const rootCertificate = generateRootCert(rootDn, rootKey);
  const leafKey = generateKey();
  const leafDn = OpenSSL.X509.Name.parse("/DC=org/DC=fake/CN=Fake");
  const leafSerial = 2;
  const leafCdp = "    [crlDistPts]\n    URI.1 = http://www.example.com/crl\n";
  let leafConfig: InstanceType<typeof OpenSSL.Config>;
  beforeAll(async () => {
    leafConfig = await OpenSSL.Config.parse(leafCdp);
  });

  const leafCertificate = ({
    leafNotAfter = new Date(Date.now() + HOUR),
    leafSigningKey = rootKey,
  }: { leafNotAfter?: Date; leafSigningKey?: RSA } = {}): Certificate => {
    const cert = generateCert(leafDn, leafKey.publicKey, leafSerial, {
      issuer: rootCertificate,
      notAfter: leafNotAfter,
    });
    const ef = new OpenSSL.X509.ExtensionFactory();
    ef.config = leafConfig;
    ef.subjectCertificate = cert;
    cert.addExtension(ef.createExtension("crlDistributionPoints", "@crlDistPts"));
    cert.sign(leafSigningKey, "sha256");
    return cert;
  };

  const defaultCrl = () => issueCrl([], { issuer: rootCertificate, issuerKey: rootKey });
  const x5cHeader = (cert: Certificate = leafCertificate()) => [
    Base64.strictEncode64(cert.toDer()),
  ];
  const keyfinder = ({
    roots = [rootCertificate],
    crls = [defaultCrl()],
    header = x5cHeader(),
  }: { roots?: Certificate[] | null; crls?: CRL[] | null; header?: unknown } = {}) =>
    new X5cKeyFinder(roots, crls).from(header);

  it("returns the public key from a certificate that is signed by trusted roots and not revoked", () => {
    const leaf = leafCertificate();
    const key = keyfinder({ header: x5cHeader(leaf) }) as RSA;
    expect(key).toBeInstanceOf(OpenSSL.PKey.RSA);
    expect(key.publicKey.toDer()).toEqual((leaf.publicKey as RSA).toDer());
  });

  describe("already parsed certificates", () => {
    it("returns the public key from a certificate that is signed by trusted roots and not revoked", () => {
      const leaf = leafCertificate();
      const key = keyfinder({ header: [leaf] }) as RSA;
      expect(key).toBeInstanceOf(OpenSSL.PKey.RSA);
      expect(key.publicKey.toDer()).toEqual((leaf.publicKey as RSA).toDer());
    });
  });

  describe("::JWT.decode", () => {
    const tokenPayload = { data: "something" };

    it("returns the encoded payload after successful certificate path verification", () => {
      const encodedToken = JWT.encode(tokenPayload, leafKey, "RS256", { x5c: x5cHeader() });
      const decodedPayload = JWT.decode(encodedToken, null, true, {
        algorithms: ["RS256"],
        x5c: { rootCertificates: [rootCertificate], crls: [defaultCrl()] },
      })[0];
      expect(decodedPayload).toEqual(tokenPayload);
    });
  });

  describe("certificate", () => {
    describe("expired", () => {
      it("raises an error", () => {
        const error =
          "Certificate verification failed: certificate has expired. Certificate subject: /DC=org/DC=fake/CN=Fake.";
        const header = x5cHeader(leafCertificate({ leafNotAfter: new Date(Date.now() - HOUR) }));
        expect(() => keyfinder({ header })).toThrow(new VerificationError(error));
      });
    });

    describe("signature could not be verified with the given trusted roots", () => {
      it("raises an error", () => {
        const error =
          "Certificate verification failed: certificate signature failure. Certificate subject: /DC=org/DC=fake/CN=Fake.";
        const header = x5cHeader(leafCertificate({ leafSigningKey: generateKey() }));
        expect(() => keyfinder({ header })).toThrow(new VerificationError(error));
      });
    });

    describe("could not be chained to a trusted root certificate", () => {
      describe("given an array", () => {
        it("raises a verification error", () => {
          const error =
            "Certificate verification failed: unable to get local issuer certificate. Certificate subject: /DC=org/DC=fake/CN=Fake.";
          expect(() => keyfinder({ roots: [] })).toThrow(new VerificationError(error));
        });
      });

      describe("given nil", () => {
        it("raises a decode error", () => {
          const error = "Root certificates must be specified";
          expect(() => keyfinder({ roots: null })).toThrow(new ArgumentError(error));
        });
      });
    });

    describe("revoked", () => {
      it("raises an error", () => {
        const revocation: [number, Date, number] = [leafSerial, new Date(Date.now() - 60000), 1];
        const crl = issueCrl([revocation], { issuer: rootCertificate, issuerKey: rootKey });
        const error =
          "Certificate verification failed: certificate revoked. Certificate subject: /DC=org/DC=fake/CN=Fake.";
        expect(() => keyfinder({ crls: [crl] })).toThrow(new VerificationError(error));
      });
    });
  });

  describe("CRL", () => {
    describe("expired", () => {
      it("raises an error", () => {
        const nextUp = new Date(Date.now() - 60000);
        const crl = issueCrl([], { nextUp, issuer: rootCertificate, issuerKey: rootKey });
        const error =
          "Certificate verification failed: CRL has expired. Certificate subject: /DC=org/DC=fake/CN=Fake.";
        expect(() => keyfinder({ crls: [crl] })).toThrow(new VerificationError(error));
      });
    });

    describe("signature could not be verified with the given trusted roots", () => {
      it("raises an error", () => {
        const crl = issueCrl([], { issuer: rootCertificate, issuerKey: generateKey() });
        const error =
          "Certificate verification failed: CRL signature failure. Certificate subject: /DC=org/DC=fake/CN=Fake.";
        expect(() => keyfinder({ crls: [crl] })).toThrow(new VerificationError(error));
      });
    });

    describe("not given", () => {
      it("raises an error", () => {
        const error =
          "Certificate verification failed: unable to get certificate CRL. Certificate subject: /DC=org/DC=fake/CN=Fake.";
        expect(() => keyfinder({ crls: null })).toThrow(new VerificationError(error));
      });
    });
  });

  describe("when the x5c header parameter is malformed", () => {
    for (const [desc, badX5c] of [
      ["a non-array string", "not-an-array"],
      ["an integer", 123],
      ["nil", null],
      ["a hash", {}],
      ["an empty array", []],
      ["an array of non-string/non-certificate values", [123]],
      [
        "an array of valid base64 that is not a certificate",
        [Base64.strictEncode64("this is not a certificate")],
      ],
    ] as [string, unknown][]) {
      it(`raises JWT::MalformedTokenError for ${desc} rather than a raw exception`, () => {
        expect(() => keyfinder({ header: badX5c })).toThrow(MalformedTokenError);
      });
    }

    it("raises JWT::MalformedTokenError for a valid certificate mixed with a non-string", () => {
      expect(() => keyfinder({ header: [leafCertificate(), 123] })).toThrow(MalformedTokenError);
    });

    it("surfaces as JWT::MalformedTokenError through JWT.decode with the x5c option", () => {
      const encodedToken = JWT.encode({ data: "something" }, leafKey, "RS256", {
        x5c: "not-an-array",
      });
      expect(() =>
        JWT.decode(encodedToken, null, true, {
          algorithms: ["RS256"],
          x5c: { rootCertificates: [rootCertificate], crls: [defaultCrl()] },
        }),
      ).toThrow(MalformedTokenError);
    });
  });
});
