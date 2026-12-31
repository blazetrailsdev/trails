import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { describe, expect, it } from "vitest";
import {
  CertificateVerificationError,
  ChallengeMismatchError,
  ExtensionMissingError,
  Statement,
} from "../lib/index.js";

const certificate = (name: string) =>
  new OpenSSL.X509.Certificate(readFileSync(join(import.meta.dirname, "fixtures", name), "utf8"));
const testCertificate = certificate("test-certificate.pem");

describe("AndroidKeyAttestation::Statement", () => {
  const subject = () => new Statement(testCertificate);

  describe("#attestation_certificate", () => {
    it("returns true the first certificate in the chain", () => {
      expect(subject().attestationCertificate().toPem()).toBe(testCertificate.toPem());
    });
  });

  describe("#verify_challenge", () => {
    it("returns true if the challenge matches", () => {
      expect(subject().verifyChallenge("abc")).toBe(true);
    });

    it("raises an error if the challenge does not match", () => {
      expect(() => subject().verifyChallenge("foo")).toThrow(ChallengeMismatchError);
    });

    it("raises an error if the challenge is of different length", () => {
      expect(() => subject().verifyChallenge("foobar")).toThrow(ChallengeMismatchError);
    });
  });

  describe("#verify_certificate_chain", () => {
    const rootCertificate = certificate("google-software-attestation-root.pem");
    const intermediateCertificate = certificate("google-software-attestation-intermediate.pem");
    const time = new Date(Date.UTC(2019, 11, 31));
    const subject = () => new Statement(intermediateCertificate);

    it("returns true if the chain is valid", () => {
      expect(subject().verifyCertificateChain({ rootCertificates: [rootCertificate], time })).toBe(
        true,
      );
    });

    it("raises error if the chain is not valid", () => {
      expect(() => subject().verifyCertificateChain({ time })).toThrow(
        CertificateVerificationError,
      );
    });
  });

  describe("#key_description", () => {
    it("raises an error is the extension data is missing", () => {
      expect(() => new Statement(new OpenSSL.X509.Certificate()).keyDescription()).toThrow(
        ExtensionMissingError,
      );
    });
  });

  describe("#attestation_version", () => {
    it("expect(subject.attestation_version).to eq(3)", () => {
      expect(subject().attestationVersion()).toBe(3);
    });
  });

  describe("#attestation_security_level", () => {
    it("expect(subject.attestation_security_level).to eq(:trusted_environment)", () => {
      expect(subject().attestationSecurityLevel()).toBe("trustedEnvironment");
    });
  });

  describe("#keymaster_version", () => {
    it("expect(subject.keymaster_version).to eq(4)", () => {
      expect(subject().keymasterVersion()).toBe(4);
    });
  });

  describe("#keymaster_security_level", () => {
    it("expect(subject.keymaster_security_level).to eq(:trusted_environment)", () => {
      expect(subject().keymasterSecurityLevel()).toBe("trustedEnvironment");
    });
  });

  describe("#unique_id", () => {
    it('expect(subject.unique_id).to eq("")', () => {
      expect(subject().uniqueId()).toEqual(new Uint8Array(0));
    });
  });

  describe("#tee_enforced", () => {
    const subject = () => new Statement(testCertificate).teeEnforced();

    describe("#purpose", () => {
      it("expect(subject.purpose).to match_array([:sign, :verify])", () => {
        expect([...subject().purpose()!].sort()).toEqual(["sign", "verify"]);
      });
    });

    describe("#origin", () => {
      it("expect(subject.origin).to eq(:generated)", () => {
        expect(subject().origin()).toBe("generated");
      });
    });
  });

  describe("#software_enforced", () => {
    const subject = () => new Statement(testCertificate).softwareEnforced();

    describe("#creation_date", () => {
      it("expect(subject.creation_date).to eq(Time.utc(2018, 07, 29, 12, 31, 54))", () => {
        expect(subject().creationDate()).toEqual(new Date(Date.UTC(2018, 6, 29, 12, 31, 54)));
      });
    });

    describe("#all_applications", () => {
      it("expect(subject.all_applications).to be false", () => {
        expect(subject().allApplications()).toBe(false);
      });
    });
  });
});
