import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [
    { name: "webauthn", version: "v3.5.2" },
    { name: "cose", version: "v1.4.0" },
  ],
  units: [
    {
      name: "webauthn",
      tsRoot: "packages/webauthn/lib",
      testRoot: "packages/webauthn/test/",
      testGlobs: ["packages/webauthn/test/{,authenticator-data/,attestation-statement/,public-key-credential/}*.test.ts"],
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
    {
      name: "cose",
      tsRoot: "packages/webauthn/lib/cose",
      testRoot: "packages/webauthn/test/cose/",
      testGlobs: ["packages/webauthn/test/cose/**/*.test.ts"],
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
  unportedFiles: [
    { pattern: "algorithm/hmac.rb", package: "cose", reason: "PERMANENT: webauthn never makes or reads one (RFC 0480 \u00a7 1); only COSE's keys and signature algorithms are ported." },
    { pattern: "encrypt0.rb", testFile: "encrypt0_spec.rb", package: "cose", reason: "PERMANENT: webauthn never makes or reads one (RFC 0480 \u00a7 1); only COSE's keys and signature algorithms are ported." },
    { pattern: "encrypt.rb", testFile: "encrypt_spec.rb", package: "cose", reason: "PERMANENT: webauthn never makes or reads one (RFC 0480 \u00a7 1); only COSE's keys and signature algorithms are ported." },
    { pattern: "key/symmetric.rb", testFile: "symmetric_spec.rb", package: "cose", reason: "PERMANENT: webauthn never makes or reads one (RFC 0480 \u00a7 1); only COSE's keys and signature algorithms are ported." },
    { pattern: "mac0.rb", testFile: "mac0_spec.rb", package: "cose", reason: "PERMANENT: webauthn never makes or reads one (RFC 0480 \u00a7 1); only COSE's keys and signature algorithms are ported." },
    { pattern: "mac.rb", testFile: "mac_spec.rb", package: "cose", reason: "PERMANENT: webauthn never makes or reads one (RFC 0480 \u00a7 1); only COSE's keys and signature algorithms are ported." },
    { pattern: "recipient.rb", testFile: "recipient_spec.rb", package: "cose", reason: "PERMANENT: webauthn never makes or reads one (RFC 0480 \u00a7 1); only COSE's keys and signature algorithms are ported." },
    { pattern: "security_message.rb", package: "cose", reason: "PERMANENT: webauthn never makes or reads one (RFC 0480 \u00a7 1); only COSE's keys and signature algorithms are ported." },
    { pattern: "security_message/headers.rb", package: "cose", reason: "PERMANENT: webauthn never makes or reads one (RFC 0480 \u00a7 1); only COSE's keys and signature algorithms are ported." },
    { pattern: "sign1.rb", testFile: "sign1_spec.rb", package: "cose", reason: "PERMANENT: webauthn never makes or reads one (RFC 0480 \u00a7 1); only COSE's keys and signature algorithms are ported." },
    { pattern: "signature.rb", testFile: "signature_spec.rb", package: "cose", reason: "PERMANENT: webauthn never makes or reads one (RFC 0480 \u00a7 1); only COSE's keys and signature algorithms are ported." },
    { pattern: "sign.rb", testFile: "sign_spec.rb", package: "cose", reason: "PERMANENT: webauthn never makes or reads one (RFC 0480 \u00a7 1); only COSE's keys and signature algorithms are ported." },
    {
      pattern: "attestation_statement/android_safetynet.rb",
      testFile: "android_safetynet_spec.rb",
      package: "webauthn",
      reason: "PERMANENT: Android SafetyNet and the safety_net_attestation gem are not ported, by the operator's decision (RFC 0480, Non-goals). The format raises FormatNotSupportedError.",
    },
  ],
} satisfies PackageParityConfig;
