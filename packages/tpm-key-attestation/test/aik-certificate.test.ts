import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { describe, expect, it } from "vitest";
import { AIKCertificate } from "../lib/index.js";
import { SECOND, createRsaKey, sanConfig, type Certificate } from "./spec-helper.js";

const key = createRsaKey();

async function buildCertificate({
  subject = "",
  startTime = new Date(Date.now() - SECOND),
  endTime = new Date(startTime.getTime() + 60 * SECOND),
  basicConstraints = "CA:FALSE",
  extendedKeyUsage = "2.23.133.8.3",
  sanCritical = true,
  manufacturer = "id:4E544300",
  model = "TPM test model",
  version = "id:42",
} = {}): Promise<Certificate> {
  const certificate = new OpenSSL.X509.Certificate();
  certificate.version = 2;
  certificate.subject = OpenSSL.X509.Name.parse(subject);
  certificate.notBefore = startTime;
  certificate.notAfter = endTime;
  certificate.publicKey = key;

  const extensionFactory = new OpenSSL.X509.ExtensionFactory();
  extensionFactory.config = await sanConfig({ manufacturer, model, version });

  certificate.extensions = [
    extensionFactory.createExtension("basicConstraints", basicConstraints, true),
    extensionFactory.createExtension("extendedKeyUsage", extendedKeyUsage),
    extensionFactory.createExtension("subjectAltName", "ASN1:SEQUENCE:dir_seq", sanCritical),
  ];

  certificate.sign(key, OpenSSL.Digest.new("SHA256"));

  return certificate;
}

const aikCertificate = async (options?: Parameters<typeof buildCertificate>[0]) =>
  new AIKCertificate(await buildCertificate(options));

describe("TPM::AIKCertificate", () => {
  describe("#conformant?", () => {
    it("returns true if everything's in place", async () => {
      expect((await aikCertificate()).isConformant()).toBeTruthy();
    });

    describe("when version is incorrect", () => {
      it("returns false", async () => {
        const certificate = await buildCertificate();
        certificate.version = 3;
        expect(new AIKCertificate(certificate).isConformant()).toBeFalsy();
      });
    });

    describe("when Extended Key Usage extension is not tcg-kp-AIKCertificate OID", () => {
      it("returns false", async () => {
        const options = { extendedKeyUsage: "2.23.133.8.4" };
        expect((await aikCertificate(options)).isConformant()).toBeFalsy();
      });
    });

    describe("when Basic Constrains extension is not set to CA:FALSE", () => {
      it("returns false", async () => {
        const options = { basicConstraints: "CA:TRUE" };
        expect((await aikCertificate(options)).isConformant()).toBeFalsy();
      });
    });

    describe("when it hasn't yet started", () => {
      it("returns false", async () => {
        const options = { startTime: new Date(Date.now() + 30 * SECOND) };
        expect((await aikCertificate(options)).isConformant()).toBeFalsy();
      });
    });

    describe("when it has expired", () => {
      it("returns false", async () => {
        const options = { endTime: new Date() };
        expect((await aikCertificate(options)).isConformant()).toBeFalsy();
      });
    });

    describe("because subject is not empty", () => {
      it("returns false", async () => {
        expect((await aikCertificate({ subject: "/CN=CN" })).isConformant()).toBeFalsy();
      });
    });

    describe("when the subject alternative name is invalid", () => {
      describe("because the extension is not critical", () => {
        it("returns false", async () => {
          expect((await aikCertificate({ sanCritical: false })).isConformant()).toBeFalsy();
        });
      });

      describe("because the manufacturer is unknown", () => {
        it("returns false", async () => {
          const options = { manufacturer: "id:F0000000" };
          expect((await aikCertificate(options)).isConformant()).toBeFalsy();
        });
      });

      describe("because the model is blank", () => {
        it("returns false", async () => {
          expect((await aikCertificate({ model: "" })).isConformant()).toBeFalsy();
        });
      });

      describe("because the version is blank", () => {
        it("returns false", async () => {
          expect((await aikCertificate({ version: "" })).isConformant()).toBeFalsy();
        });
      });
    });
  });
});
