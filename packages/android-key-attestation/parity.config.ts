import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "android_key_attestation", version: "v0.3.0" }],
  units: [
    {
      name: "android-key-attestation",
      tsRoot: "packages/android-key-attestation/lib",
      testRoot: "packages/android-key-attestation/test/",
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
  unportedFiles: [{ pattern: "fixed_length_secure_compare.rb", package: "android-key-attestation", reason: "PERMANENT: a refinement for openssl gems before 2.2, which have no OpenSSL.fixed_length_secure_compare; ruby-compat's OpenSSL has it." }],
} satisfies PackageParityConfig;
