# @blazetrails/tpm-key-attestation

A port of Ruby's
[`tpm-key_attestation`](https://github.com/cedarcode/tpm-key_attestation) gem
0.14.3 (`vendor/tpm-key_attestation`): it checks a TPM's statement that a key
was made inside it. `@blazetrails/webauthn` verifies Windows Hello with it. The
`openssl-signature_algorithm` gem 1.3.0 (`vendor/openssl-signature_algorithm`)
is ported in the same package. The package has no npm dependency.

<!-- typecheck:setup
declare const certifyInfo: Uint8Array;
declare const signature: Uint8Array;
declare const certifiedKey: Uint8Array;
declare const certificates: Uint8Array[];
declare const qualifyingData: Uint8Array;
-->

```ts
import { ALG_RSASSA, ALG_SHA256, KeyAttestation } from "@blazetrails/tpm-key-attestation";

const attestation = new KeyAttestation(
  certifyInfo,
  signature,
  certifiedKey,
  certificates,
  qualifyingData,
  { signatureAlgorithm: ALG_RSASSA, hashAlgorithm: ALG_SHA256 },
);

if (attestation.isValid()) attestation.key();
```

`KeyAttestation.TRUSTED_CERTIFICATES` holds the TPM vendors' root certificates.
They are the gem's own files, byte for byte, read from `dist/certificates` the
first time a chain needs them.

`@blazetrails/tpm-key-attestation/openssl/signature-algorithm` is
`OpenSSL::SignatureAlgorithm`: `RSAPSS`, `RSAPKCS1` and `ECDSA`, each verifying
only under the curve or key it was built for. `Ed25519` is not ported: the gem
loads it only where the `ed25519` gem is installed.
