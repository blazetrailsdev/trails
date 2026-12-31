# webauthn — Claude guide

Rules that bind only inside `packages/webauthn`. The repo-wide rules are in the
root [CLAUDE.md](../../CLAUDE.md).

## Android SafetyNet is not ported (`AttestationStatement::AndroidSafetynet`)

`attestation_statement/android_safetynet.rb` needs the `safety_net_attestation`
gem, for a service Google shut down. RFC 0480 leaves it out (Non-goals).
`AttestationStatement.from("android-safetynet", …)` raises
`FormatNotSupportedError`, as an unknown format does. Its unported-files rows
and the skipped examples that need it are permanent.

## Of `cose`, only public keys and signature algorithms are ported

WebAuthn never makes or reads the rest: `COSE::Sign1`, `Mac0`, `Encrypt0` and
their like, `Algorithm::HMAC` and `Key::Symmetric`. `COSE.Key.deserialize` raises `UnknownKeyType`
for a symmetric key.

## An expected origin is a list, never a String (`valid_origin?`)

`AuthenticatorResponse#verify` takes `expected_origin` from its caller. The gem
answers `expected_origin.include?(client_data.origin)`, which on a String is a
substring test: `"https://example.com"` would accept `https://example.co`.
`verify` here is typed to an array or a `Set`, and `isValidOrigin` is false for
a String (RFC 0480, story `webauthn-attestation-response`).
`RelyingParty#allowed_origins=` still wraps a String in an array, as the gem
does.

## Signature checks are synchronous

A promise is truthy, so one missed `await` would accept any signature. Every
`verify` here is therefore synchronous, on ruby-compat's `OpenSSL::PKey`.
`RelyingParty#verifyAuthentication` alone is async, because its block loads the
stored credential. Do not make another one async, and do not back one with
`crypto.subtle` or an npm package.

## `rsapkcs1-algorithm.ts` is not under `lib/cose/`

It ports the webauthn gem's `lib/cose/rsapkcs1_algorithm.rb`, a file the `cose`
gem does not have. The `cose` parity unit owns `lib/cose/`, and
`extraLibPaths: ["lib/cose"]` in `vendor/sources.ts` maps the gem's file to
`lib/`. Under `lib/cose/` the file counts as invented surface in `cose` and its
methods as missing from `webauthn`.
