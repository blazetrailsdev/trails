# @blazetrails/omniauth-saml

The port of the `omniauth-saml` gem 2.2.5 (`OmniAuth::Strategies::SAML`): sign-in
with a SAML 2.0 identity provider, single logout, and service provider metadata.
XML signatures and decryption come from the npm
[`@node-saml/node-saml`](https://www.npmjs.com/package/@node-saml/node-saml)
package. The checks, messages and option names that `ruby-saml` 1.18.1 provides in
Ruby are in `lib/ruby-saml`. RFC `0453-omniauth-saml-via-npm` is the design.

## Use

Import the package to register the strategy, then name it to the OmniAuth builder:

```ts
import { Builder } from "@blazetrails/omniauth";
import "@blazetrails/omniauth-saml";
import { Trails } from "@blazetrails/trailties";

Trails.application!.config.middleware.use(Builder, {}, (builder: Builder) => {
  builder.provider("saml", {
    spEntityId: "https://app.example.com/auth/saml/metadata",
    idpSsoServiceUrl: "https://idp.example.com/sso",
    idpCert: "-----BEGIN CERTIFICATE-----\n…",
    idpEntityId: "https://idp.example.com/metadata",
  });
});
```

| Path                  | Does                                                                     |
| --------------------- | ------------------------------------------------------------------------ |
| `POST /auth/saml`     | redirects to the identity provider                                       |
| `/auth/saml/callback` | checks the response, sets `omniauth.auth` and the two session keys       |
| `/auth/saml/metadata` | serves the service provider metadata to give to the identity provider    |
| `/auth/saml/spslo`    | starts a logout                                                          |
| `/auth/saml/slo`      | receives the answer to it, or a logout the identity provider has started |

The session keys are `saml_uid` and `saml_session_index`, and `saml_transaction_id`
during a logout. A rejected response fails with `invalid-ticket`.

A trails application loads nokogiri when it boots. Anywhere else, load it before the
first request:

```ts
import { Nokogiri } from "@blazetrails/nokogiri";

await Nokogiri.loadPath["nokogiri/extension"]();
```

## Options

The options are the gem's and ruby-saml's, in camelCase: `:idp_cert` is `idpCert`.
Attribute names are the identity provider's own, so `attributeStatements` lists
`"first_name"` as well as `"firstName"`, and the auth hash has `firstName`.

Give `idpCert` (or `idpCertMulti.signing`) rather than `idpCertFingerprint`. A
fingerprint cannot be used when the only signature is inside an encrypted assertion.
Set `idpEntityId` and `spEntityId`: as in the gem, the issuer and the audience are
not checked without them. The callback URL is sent as the issuer when there is no
`spEntityId`, since node-saml needs one.

These raise a `SettingError` that names the option, because node-saml cannot do what
they ask for:

- `nameIdentifierValueRequested`, `authnContextDeclRef`
- `protocolBinding` or `assertionConsumerServiceBinding` other than HTTP-POST
- `idpSsoServiceBinding` or `idpSloServiceBinding` of HTTP-POST, or
  `security.embedSign`, for a message that is signed
- `compressResponse: false`, `checkMalformedDoc: false`
- `security.metadataSigned`
- `security.signatureMethod` or `security.digestMethod` other than SHA-1, SHA-256 and
  SHA-512. The default is SHA-1, as in ruby-saml; set SHA-256
- `spCertMulti` with more than one decryption key

## The response object

`auth.extra.responseObject` has these members, not all of ruby-saml's:

- `nameId`, `sessionindex`, `attributes`
- `isValid()`, `errors`, `soft`, `settings`, `options`
- `isSuccess()`, `statusCode`, `statusMessage`, `inResponseTo`, `destination`
- `response`, the XML as received, and `document`, the same parsed. Neither is
  verified: take a user's identity only from `nameId` and `attributes`

`auth.extra.rawInfo` is the same `attributes`: `get(name)` answers the first value,
`multi(name)` every value, and `all()` the lot. There is also `fetch`, `single`,
`isInclude` and `each`.

## Differences from the gem

- `isValid`, `validate` and `create` are async. `nameId` and `sessionindex` raise
  until `isValid` has answered true.
- The callbacks `sloRelayStateValidator`, `sloDefaultRelayState` and
  `idpSloSessionDestroy` may be async.
- These are rejected, and the gem accepts them:
  - a `SubjectConfirmationData`, or a `Conditions` with a `NotBefore`, that has no
    `NotOnOrAfter`
  - a signature with an empty reference URI or more than two transforms, or one that
    uses RSA-SHA384
  - more than one `Issuer` in an element
  - with `security.wantAssertionsSigned`, an Assertion signature that does not verify
    inside a Response whose signature does. The gem only checks that there is one
  - a `SubjectConfirmation` with no `SubjectConfirmationData`, or with one that has no
    attributes
  - an encrypted assertion that does not declare its own namespace prefix, and relies on
    the Response for it. It is reported as an invalid signature
  - an assertion encrypted with AES-192, an `EncryptedID` or an `EncryptedAttribute`
- `isValid(true)` collects every error up to an invalid signature, and skips every check
  after the signature. The gem checks the signature last.
- `skipSubjectConfirmation` and `skipConditions` skip the checks the gem makes, and not
  those in the list above.
- A `LogoutResponse` has no `StatusMessage`. The gem sends "Successfully Signed Out".
- With `idpCertFingerprint` and `idpCert` both set, `idpCert` has to match the
  fingerprint, unless the signature carries no certificate. As in the gem,
  `idpCertMulti.signing` is used without the fingerprint.
- As in the gem, a certificate embedded in the signature has to be the configured one.
  When the only signature is inside an encrypted assertion, its certificate is not
  compared: only the key has to match.
- An `AuthnRequest` always has a `ProtocolBinding` and a `NameIDPolicy`.
- An empty `RelayState` is left out of a signed URL.

As in the gem, a response may be sent twice while it is valid, it need not answer a
request this app made, and a logout message without a signature is accepted.
