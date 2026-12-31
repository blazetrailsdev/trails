# webauthn — Claude guide

Rules that bind only inside `packages/webauthn`. The repo-wide rules are in the
root [CLAUDE.md](../../CLAUDE.md).

## Android SafetyNet is not ported (`AttestationStatement::AndroidSafetynet`)

`attestation_statement/android_safetynet.rb` needs the `safety_net_attestation`
gem, for a service Google shut down. RFC 0480 leaves it out (Non-goals).
`AttestationStatement.from("android-safetynet", …)` raises
`FormatNotSupportedError`, as an unknown format does. Its unported-files rows
and its 8 skipped examples are permanent.

## Of `cose`, only public keys and signature algorithms are ported

WebAuthn never makes or reads the rest: `COSE::Sign1`, `Mac0`, `Encrypt0` and
their like, `Algorithm::HMAC` and `Key::Symmetric`. `COSE.Key.deserialize` raises `UnknownKeyType`
for a symmetric key.

## Signature checks are synchronous

A promise is truthy, so one missed `await` would accept any signature. Every
`verify` here is therefore synchronous, on ruby-compat's `OpenSSL::PKey`.
`RelyingParty#verifyAuthentication` alone is async, because its block loads the
stored credential. Do not make another one async, and do not back one with
`crypto.subtle` or an npm package.
