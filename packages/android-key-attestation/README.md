# @blazetrails/android-key-attestation

A port of Ruby's
[`android_key_attestation`](https://github.com/bdewater/android_key_attestation)
gem 0.3.0 (`vendor/android_key_attestation`): it reads the certificate extension
in which an Android device states how a key was made. `@blazetrails/webauthn`
verifies the `android-key` format with it. The package has no npm dependency.

<!-- typecheck:setup
import type { OpenSSL } from "@blazetrails/ruby-compat/openssl";
declare const certificates: InstanceType<typeof OpenSSL.X509.Certificate>[];
declare const challenge: Uint8Array;
-->

```ts
import { Statement } from "@blazetrails/android-key-attestation";

const statement = new Statement(...certificates);

statement.verifyCertificateChain(); // throws CertificateVerificationError
statement.verifyChallenge(challenge); // throws ChallengeMismatchError
statement.teeEnforced().purpose(); // ["sign", "verify"]
```

`Statement.GOOGLE_ROOT_CERTIFICATES` holds the roots a chain must end at.
