# @blazetrails/webauthn

A port of Ruby's [`webauthn`](https://github.com/cedarcode/webauthn-ruby) gem
3.5.2 (`vendor/webauthn`): the server side of passkeys and security keys, which
WebAuthn calls the relying party. The `cose` gem 1.4.0 (`vendor/cose`), which
reads the keys, is ported in the same package as `COSE`. The package has no npm
dependency.

```ts
import { configure, Credential, generateUserId } from "@blazetrails/webauthn";

configure((config) => {
  config.allowedOrigins = ["https://auth.example.com"];
  config.rpName = "Example Inc.";
});
```

## Registering a credential

<!-- typecheck:setup
import { Credential, generateUserId } from "@blazetrails/webauthn";
declare const params: Parameters<typeof Credential.fromCreate>[0];
-->

```ts
const options = Credential.optionsForCreate({
  user: { id: generateUserId(), name: "ana@example.com" },
  exclude: [],
});
const challenge = options.challenge(); // keep it in the session
const json = options.asJson(); // send it to the browser

const credential = Credential.fromCreate(params);
credential.verify(challenge); // throws a WebAuthn.Error unless it is good
credential.id;
credential.publicKey();
credential.signCount();
```

## Signing in

<!-- typecheck:setup
import { Credential } from "@blazetrails/webauthn";
declare const params: Parameters<typeof Credential.fromGet>[0];
declare const challenge: string;
declare const stored: { publicKey: string; signCount: number };
-->

```ts
const options = Credential.optionsForGet({ allow: ["credential-id"] });

const credential = Credential.fromGet(params);
credential.verify(challenge, { publicKey: stored.publicKey, signCount: stored.signCount });
credential.signCount(); // store it
```

An app with more than one relying party builds a `RelyingParty` for each and
calls `optionsForRegistration`, `verifyRegistration`, `optionsForAuthentication`
and `verifyAuthentication` on it. `verifyAuthentication` is the one async method:
its last argument may load the stored credential from the database, and **its
promise must be awaited**. Everything else is synchronous, and throws.

<!-- typecheck:setup
import type { Credential, RelyingParty } from "@blazetrails/webauthn";
declare const relyingParty: RelyingParty;
declare const params: Parameters<typeof Credential.fromGet>[0];
declare const challenge: string;
declare const WebauthnCredential: {
  findBy(attributes: { webauthnId: string }): Promise<{ publicKey: string; signCount: number }>;
};
-->

```ts
const [credential, stored] = await relyingParty.verifyAuthentication(
  params,
  challenge,
  undefined,
  (credential) => WebauthnCredential.findBy({ webauthnId: credential.id }),
);
```

## Pages in another site's frame

A response from a page in another site's frame is accepted, as in the gem. Set
`verifyCrossOrigin` to refuse it unless `allowedTopOrigins` names the outer site:

```ts
import { WebAuthn } from "@blazetrails/webauthn";

WebAuthn.configure((config) => {
  config.verifyCrossOrigin = true;
  config.allowedTopOrigins = ["https://partner.example.com"];
});
```

## In tests

`FakeClient` answers as a browser and its authenticator would. It holds private
keys in memory, so it is not in the main entry.

<!-- typecheck:setup
declare const challenge: string;
-->

```ts
import { FakeClient } from "@blazetrails/webauthn/fake-client";

const client = new FakeClient("https://auth.example.com");
const params = client.create({ challenge });
```

`U2fMigrator`, which turns a credential from the older `u2f` gem into a WebAuthn
one, is at `@blazetrails/webauthn/u2f-migrator`.

## Attestation formats

`none`, `packed`, `fido-u2f`, `apple`, `android-key` and `tpm` are verified. A
certificate chain is checked offline, against the roots the package ships
(Apple, Google, the TPM vendors) and those a finder in
`attestationRootCertificatesFinders` returns. With no root it is refused.

`android-safetynet` is not ported, because Google shut the service down. It
raises `AttestationStatement.FormatNotSupportedError`, as an unknown format does.

## Where the port differs from the gem

- **`asJson()`, not `toJSON()`.** Ruby's `to_json` finds `as_json` on its own.
  `JSON.stringify(options)` does not call `asJson`, so write
  `JSON.stringify(options.asJson())`.
- **Of the `cose` gem, only the public keys and signature algorithms** are
  ported: WebAuthn has no use for its messages and symmetric keys. Reading a
  symmetric key raises `COSE.UnknownKeyType`.
- **`publicKey` and byte strings are `Uint8Array`** where Ruby has binary
  Strings. What `verify` and `fromCreate` take and return is encoded text, as in
  the gem.
