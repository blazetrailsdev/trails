import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { KeyAttestation, TPM as TopLevelTPM } from "@blazetrails/tpm-key-attestation";
import { concat } from "@blazetrails/tpm-key-attestation/bin-data";
import { describe, expect, it, vi } from "vitest";
import { TPM } from "../../lib/attestation-statement/tpm.js";
import type { FakeCredential } from "../../lib/fake-authenticator/authenticator-data.js";
import { FakeAuthenticator } from "../../lib/fake-authenticator.js";
import { AuthenticatorData, configuration } from "../../lib/index.js";
import {
  bytes,
  createEcKey,
  createRootCertificate,
  createRsaKey,
  finderFor,
  issueCertificate,
  SECOND,
  type Certificate,
  type EC,
  type RSA,
} from "../spec-helper.js";

const clientDataHash = OpenSSL.Digest.digest("SHA256", "{}");

const authenticatorDataFor = (
  publicKey: FakeCredential["publicKey"],
  options: { aaguid?: Uint8Array } = {},
) =>
  AuthenticatorData.deserialize(
    new FakeAuthenticator.AuthenticatorData({
      rpIdHash: OpenSSL.Digest.digest("SHA256", "RP"),
      credential: { id: bytes("0".repeat(16)), publicKey },
      ...options,
    }).serialize(),
  );

const after = (seconds: number) => new Date(Date.now() + seconds * SECOND);

interface AikCertificateOptions {
  version?: number;
  subject?: string;
  basicConstraints?: string;
  extendedKeyUsage?: string;
  sanCritical?: boolean;
  sanManufacturer?: string;
  sanModel?: string;
  sanVersion?: string;
  startTime?: Date;
  endTime?: Date;
}

async function createAikCertificate(
  rootCertificate: Certificate,
  rootKey: EC | RSA,
  aik: EC | RSA,
  {
    version = 2,
    subject = "",
    basicConstraints = "CA:FALSE",
    extendedKeyUsage = "2.23.133.8.3",
    sanCritical = true,
    sanManufacturer = "id:4E544300",
    sanModel = "TPM test model",
    sanVersion = "id:42",
    startTime = after(-1),
    endTime = after(60),
  }: AikCertificateOptions,
): Promise<Certificate> {
  const extensionFactory = new OpenSSL.X509.ExtensionFactory();
  extensionFactory.config = await OpenSSL.Config.parse(`
[dir_seq]
seq = EXPLICIT:4,SEQUENCE:dir_seq_seq

[dir_seq_seq]
set = SET:dir_set

[dir_set]
seq.1 = SEQUENCE:dir_seq_1
seq.2 = SEQUENCE:dir_seq_2
seq.3 = SEQUENCE:dir_seq_3

[dir_seq_1]
oid=OID:2.23.133.2.1
str=UTF8:"${sanManufacturer}"

[dir_seq_2]
oid=OID:2.23.133.2.2
str=UTF8:"${sanModel}"

[dir_seq_3]
oid=OID:2.23.133.2.3
str=UTF8:"${sanVersion}"
`);

  const certificate = issueCertificate(rootCertificate, rootKey, aik, {
    version: 2,
    name: subject,
    notBefore: startTime,
    notAfter: endTime,
    extensions: [
      extensionFactory.createExtension("basicConstraints", basicConstraints, true),
      extensionFactory.createExtension("extendedKeyUsage", extendedKeyUsage),
      extensionFactory.createExtension("subjectAltName", "ASN1:SEQUENCE:dir_seq", sanCritical),
    ],
  });
  if (version !== 2) certificate.version = version;
  return certificate;
}

type Parameters = Record<string, number>;

const rsaParameters = (credentialKey: RSA): Parameters => ({
  symmetric: TopLevelTPM.ALG_NULL,
  scheme: TopLevelTPM.ALG_RSASSA,
  keyBits: credentialKey.n!.numBits(),
  exponent: 0x00,
});

const ecParameters: Parameters = {
  symmetric: TopLevelTPM.ALG_NULL,
  scheme: TopLevelTPM.ALG_ECDSA,
  curveId: TopLevelTPM.ECC_NIST_P256,
  kdf: TopLevelTPM.ALG_NULL,
};

function rsaPubArea(key: RSA, parameters: Parameters | null): Uint8Array {
  const tPublic = new TopLevelTPM.TPublic();
  tPublic.algType = TopLevelTPM.ALG_RSA;
  tPublic.nameAlg = TopLevelTPM.ALG_SHA1;
  if (parameters) Object.assign(tPublic.parameters, parameters);
  (tPublic.unique as { buffer: Uint8Array }).buffer = key.n!.toS(2);

  return tPublic.toBinaryS();
}

function ecPubArea(key: EC, parameters: Parameters): Uint8Array {
  const tPublic = new TopLevelTPM.TPublic();
  tPublic.algType = TopLevelTPM.ALG_ECC;
  tPublic.nameAlg = TopLevelTPM.ALG_SHA1;
  Object.assign(tPublic.parameters, parameters);

  const publicKeyBytes = key.publicKey!.toBn().toS(2).slice(1);
  const coordinateLength = publicKeyBytes.length / 2;
  const unique = tPublic.unique as { x: { buffer: Uint8Array }; y: { buffer: Uint8Array } };
  unique.x.buffer = publicKeyBytes.slice(0, coordinateLength);
  unique.y.buffer = publicKeyBytes.slice(coordinateLength);

  return tPublic.toBinaryS();
}

const certInfoFor = (pubArea: Uint8Array, extraData: Uint8Array): Uint8Array => {
  const sAttest = new TopLevelTPM.SAttest();
  sAttest.magic = TopLevelTPM.GENERATED_VALUE;
  sAttest.attestedType = TopLevelTPM.ST_ATTEST_CERTIFY;
  sAttest.extraData.buffer = extraData;
  sAttest.attested.name.name.hashAlg = TopLevelTPM.ALG_SHA1;
  sAttest.attested.name.name.digest = OpenSSL.Digest.digest("SHA1", pubArea);

  return sAttest.toBinaryS();
};

interface Given {
  algorithm?: number;
  credentialKey?: EC | RSA;
  aik?: EC | RSA;
  sign?: (aik: EC | RSA, certInfo: Uint8Array) => Uint8Array;
  pubArea?: Uint8Array;
  parameters?: Parameters;
  extraData?: (authenticatorDataBytes: Uint8Array) => Uint8Array;
  tpmVersion?: string;
  tpmCertificates?: (rootCertificate: Certificate) => Certificate[];
  configureFinder?: boolean;
  aikCertificate?: AikCertificateOptions;
}

describe("TPM attestation statement", () => {
  describe("#valid?", () => {
    describe("AttCA attestation", () => {
      const isValid = async ({
        algorithm = -257,
        credentialKey = createRsaKey(),
        aik = createRsaKey(),
        sign = (aik, certInfo) => aik.sign("SHA256", certInfo),
        pubArea,
        parameters,
        extraData = (authenticatorDataBytes) => concat(authenticatorDataBytes, clientDataHash),
        tpmVersion = "2.0",
        tpmCertificates = (rootCertificate) => [rootCertificate],
        configureFinder = false,
        aikCertificate = {},
      }: Given = {}) => {
        const authenticatorData = authenticatorDataFor(credentialKey.publicKey!);
        pubArea ??=
          credentialKey instanceof OpenSSL.PKey.RSA
            ? rsaPubArea(credentialKey, parameters ?? rsaParameters(credentialKey))
            : ecPubArea(credentialKey, parameters ?? ecParameters);
        const certInfo = certInfoFor(
          pubArea,
          OpenSSL.Digest.digest("SHA256", extraData(authenticatorData.data())),
        );
        const rootKey = createRsaKey();
        const rootCertificate = createRootCertificate(rootKey);
        const certificate = await createAikCertificate(
          rootCertificate,
          rootKey,
          aik,
          aikCertificate,
        );
        vi.spyOn(KeyAttestation, "TRUSTED_CERTIFICATES", "get").mockReturnValue(
          tpmCertificates(rootCertificate),
        );
        if (configureFinder) {
          configuration().attestationRootCertificatesFinders = finderFor(rootCertificate);
        }
        return new TPM({
          ver: tpmVersion,
          alg: algorithm,
          x5c: [certificate.toDer()],
          sig: sign(aik, certInfo),
          certInfo,
          pubArea,
        }).isValid(authenticatorData, clientDataHash);
      };

      it("works if everything's fine", async () => {
        expect(await isValid()).toBeTruthy();
      });

      describe("when the attestation certificate is not signed by a TPM", () => {
        const tpmCertificates = () => [createRootCertificate(createRsaKey())];

        it("fails", async () => {
          expect(await isValid({ tpmCertificates })).toBeFalsy();
        });

        it("returns true if they are configured", async () => {
          expect(await isValid({ tpmCertificates, configureFinder: true })).toBeTruthy();
        });
      });

      describe("when EC algorithm", () => {
        const ec = (given: Given = {}) =>
          isValid({ algorithm: -7, aik: createEcKey(), credentialKey: createEcKey(), ...given });

        it("works", async () => {
          expect(await ec()).toBeTruthy();
        });

        describe("when pubArea is invalid", () => {
          describe("because unique field doesn't represent the same key as credentialPublicKey", () => {
            it("returns false", async () => {
              expect(await ec({ pubArea: ecPubArea(createEcKey(), ecParameters) })).toBeFalsy();
            });
          });

          describe("because parameters are invalid", () => {
            describe("because symmetric is not null", () => {
              it("returns false", async () => {
                expect(
                  await ec({
                    parameters: { ...ecParameters, symmetric: TopLevelTPM.ALG_NULL + 1 },
                  }),
                ).toBeFalsy();
              });
            });

            describe("because scheme doesn't match the credential key alg", () => {
              it("returns false", async () => {
                expect(
                  await ec({ parameters: { ...ecParameters, scheme: TopLevelTPM.ALG_ECDSA + 1 } }),
                ).toBeFalsy();
              });
            });

            describe("because curve id don't match the credential key curve", () => {
              it("returns false", async () => {
                expect(
                  await ec({
                    parameters: { ...ecParameters, curveId: TopLevelTPM.ECC_NIST_P256 + 1 },
                  }),
                ).toBeFalsy();
              });
            });
          });
        });
      });

      describe("when RSA PSS algorithm", () => {
        const sign = (aik: EC | RSA, certInfo: Uint8Array) =>
          (aik as RSA).signPss("SHA256", certInfo, { saltLength: "max", mgf1Hash: "SHA256" });

        it("works if everything's fine", async () => {
          expect(await isValid({ algorithm: -37, sign })).toBeTruthy();
        });
      });

      describe("when TPM version is not 2.0", () => {
        it("returns false", async () => {
          expect(await isValid({ tpmVersion: "1.2" })).toBeFalsy();
        });
      });

      describe("when pubArea is invalid", () => {
        describe("because unique field doesn't represent the same key as credentialPublicKey", () => {
          it("returns false", async () => {
            expect(await isValid({ pubArea: rsaPubArea(createRsaKey(), null) })).toBeFalsy();
          });
        });

        describe("because parameters are invalid", () => {
          const rsa = (overrides: (parameters: Parameters) => Parameters) => {
            const credentialKey = createRsaKey();
            const parameters = rsaParameters(credentialKey);
            return isValid({
              credentialKey,
              parameters: { ...parameters, ...overrides(parameters) },
            });
          };

          describe("because symmetric is not null", () => {
            it("returns false", async () => {
              expect(await rsa(() => ({ symmetric: TopLevelTPM.ALG_NULL + 1 }))).toBeFalsy();
            });
          });

          describe("because scheme doesn't match the credential key alg", () => {
            it("returns false", async () => {
              expect(await rsa(() => ({ scheme: TopLevelTPM.ALG_RSASSA + 1 }))).toBeFalsy();
            });
          });

          describe("because key bits don't match the credential key length", () => {
            it("returns false", async () => {
              expect(await rsa(({ keyBits }) => ({ keyBits: keyBits * 2 }))).toBeFalsy();
            });
          });
        });
      });

      describe("when extraData is not the concatenation of auth data + client data hash", () => {
        it("returns false", async () => {
          expect(
            await isValid({ extraData: (authenticatorDataBytes) => authenticatorDataBytes }),
          ).toBeFalsy();
        });
      });

      describe("when signature is invalid", () => {
        it("returns false", async () => {
          expect(await isValid({ sign: () => bytes("corrupted signature") })).toBeFalsy();
        });
      });

      describe("when the AIK certificate doesn't meet requirements", () => {
        describe("because version is invalid", () => {
          it("returns false", async () => {
            expect(await isValid({ aikCertificate: { version: 1 } })).toBeFalsy();
          });
        });

        describe("because subject is not empty", () => {
          it("returns false", async () => {
            expect(await isValid({ aikCertificate: { subject: "/CN=CN" } })).toBeFalsy();
          });
        });

        describe("because Extended Key Usage extension is not tcg-kp-AIKCertificate OID", () => {
          it("returns false", async () => {
            expect(
              await isValid({ aikCertificate: { extendedKeyUsage: "2.23.133.8.4" } }),
            ).toBeFalsy();
          });
        });

        describe("because Basic Constrains extension is not set to CA:FALSE", () => {
          it("returns false", async () => {
            expect(await isValid({ aikCertificate: { basicConstraints: "CA:TRUE" } })).toBeFalsy();
          });
        });

        describe("because it hasn't yet started", () => {
          it("returns false", async () => {
            expect(await isValid({ aikCertificate: { startTime: after(10) } })).toBeFalsy();
          });
        });

        describe("because it has expired", () => {
          it("returns false", async () => {
            expect(await isValid({ aikCertificate: { endTime: after(-1) } })).toBeFalsy();
          });
        });

        describe("when the subject alternative name is invalid", () => {
          describe("because the extension is not critical", () => {
            it("returns false", async () => {
              expect(await isValid({ aikCertificate: { sanCritical: false } })).toBeFalsy();
            });
          });

          describe("because the manufacturer is unknown", () => {
            it("returns false", async () => {
              expect(
                await isValid({ aikCertificate: { sanManufacturer: "id:F0000000" } }),
              ).toBeFalsy();
            });
          });

          describe("because the model is blank", () => {
            it("returns false", async () => {
              expect(await isValid({ aikCertificate: { sanModel: "" } })).toBeFalsy();
            });
          });

          describe("because the version is blank", () => {
            it("returns false", async () => {
              expect(await isValid({ aikCertificate: { sanVersion: "" } })).toBeFalsy();
            });
          });
        });
      });
    });

    describe("when attestation type is not specified", () => {
      const statement = new TPM({
        ver: "2.0",
        alg: -7,
        sig: "sig",
        certInfo: "cert-info",
        pubArea: "pub-area",
      });

      it("fails", () => {
        expect(() =>
          statement.isValid("authenticator-data" as never, "client-data-hash" as never),
        ).toThrow("Attestation type invalid");
      });
    });
  });
});
