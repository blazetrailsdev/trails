import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [
    { name: "tpm-key_attestation", version: "v0.14.3" },
    { name: "openssl-signature_algorithm", version: "v1.3.0" },
  ],
  units: [
    {
      name: "tpm-key-attestation",
      tsRoot: "packages/tpm-key-attestation/lib",
      testRoot: "packages/tpm-key-attestation/test/",
      testGlobs: ["packages/tpm-key-attestation/test/*.test.ts"],
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
    {
      name: "openssl-signature-algorithm",
      tsRoot: "packages/tpm-key-attestation/lib/openssl",
      testRoot: "packages/tpm-key-attestation/test/openssl/",
      testGlobs: ["packages/tpm-key-attestation/test/openssl/**/*.test.ts"],
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
  unportedFiles: [
    { pattern: "signature_algorithm/eddsa.rb", testFile: "eddsa_spec.rb", package: "openssl-signature-algorithm", reason: "PERMANENT: wraps the ed25519 gem, which openssl/signature_algorithm.rb does not load and neither webauthn nor tpm-key_attestation uses; COSE's EdDSA is OpenSSL's." },
  ],
} satisfies PackageParityConfig;
