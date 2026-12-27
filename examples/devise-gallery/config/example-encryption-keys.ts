/**
 * EXAMPLES ONLY. Anyone can read these keys, so they protect nothing. Development, test and the
 * playground use them to encrypt `otp_secret`. `bin/trails db:encryption:init` prints a set of
 * your own.
 */
export const EXAMPLE_ENCRYPTION_KEYS = {
  primaryKey: "example-only-primary-key-replace",
  deterministicKey: "example-only-deterministic-key-0",
  keyDerivationSalt: "example-only-key-derivation-salt",
};
