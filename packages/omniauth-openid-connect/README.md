# @blazetrails/omniauth-openid-connect

The port of the `omniauth_openid_connect` gem 0.8.2 (`OmniAuth::Strategies::OpenIDConnect`,
`vendor/omniauth_openid_connect/v0.8.2/`): sign in with any OpenID Connect provider, such as Okta,
Keycloak, Entra ID, Auth0 or Google. RFC `0452-omniauth-openid-connect-via-npm` is the design.

npm `oauth4webapi` makes the discovery, token and user-info requests, and `@blazetrails/jwt`
verifies ID tokens.

## Use

Register the app with the provider, with the callback URL
`https://your-app.example/auth/openid_connect/callback`.

### With discovery

The endpoints and keys come from the provider's `/.well-known/openid-configuration`:

```ts
import { Builder } from "@blazetrails/omniauth";
import "@blazetrails/omniauth-openid-connect";
import { Trails } from "@blazetrails/trailties";

Trails.application!.config.middleware.use(Builder, {}, (builder: Builder) => {
  builder.provider("openid_connect", {
    issuer: "https://accounts.example.com",
    discovery: true,
    clientSigningAlg: "RS256",
    pkce: true,
    scope: ["openid", "email", "profile"],
    clientOptions: {
      identifier: process.env.OIDC_CLIENT_ID,
      secret: process.env.OIDC_CLIENT_SECRET,
      redirectUri: "https://your-app.example/auth/openid_connect/callback",
    },
  });
});
```

`issuer` must equal the issuer the provider reports exactly, a trailing slash included.

### Without discovery

```ts
import { Builder } from "@blazetrails/omniauth";
import "@blazetrails/omniauth-openid-connect";
import { Trails } from "@blazetrails/trailties";

Trails.application!.config.middleware.use(Builder, {}, (builder: Builder) => {
  builder.provider("openid_connect", {
    issuer: "https://accounts.example.com",
    clientSigningAlg: "RS256",
    scope: ["openid", "email", "profile"],
    clientOptions: {
      identifier: process.env.OIDC_CLIENT_ID,
      secret: process.env.OIDC_CLIENT_SECRET,
      redirectUri: "https://your-app.example/auth/openid_connect/callback",
      host: "accounts.example.com",
      authorizationEndpoint: "/oauth2/authorize",
      tokenEndpoint: "/oauth2/token",
      userinfoEndpoint: "/oauth2/userinfo",
      jwksUri: "https://accounts.example.com/oauth2/keys",
    },
  });
});
```

`jwksUri` must be a full URL. In its place, `clientJwkSigningKey` takes a key or key set, and
`clientX509SigningKey` a certificate.

## Security

- **Set `clientSigningAlg`** to the algorithm your provider signs with. Without it, any algorithm but
  `none` is accepted, as in the gem.
- **`pkce` is off by default**, as in the gem. Turn it on if the provider supports it.
- The gem does not check `azp`, `nbf`, `at_hash`, `c_hash` or an `iat` in the future, and neither does
  this port.
- If the session holds no nonce, the callback's `nonce` parameter is used instead, as in the gem.
  Keep `sendNonce` on.

## Options

Options are the gem's in camelCase. Failure keys are in kebab-case (`csrf-detected`, `missing-code`,
`missing-id-token`, `invalid-jwt-algorithm`, `invalid-jwt-key`, `timeout`, `failed-to-connect`). An
error code the provider sends, such as `access_denied`, stays as sent.

- `state`, `pkceVerifier` and `pkceOptions.codeChallenge` may return a promise.
- `responseType` is `"code"` or `"id_token"`. Any other fails.
- `clientAuthMethod` is `"basic"` (the default), `"basic_without_www_form_urlencode"` or
  `"jwt_bearer"`. Any other value puts the client id and secret in the body. `jwt_bearer` signs with
  `clientOptions.privateKey` if it is set, and with the secret if not. `privateKey` is an
  `OpenSSL::PKey::RSA`, an `OpenSSL::PKey::EC` or a `JWT::JWK`; read a PEM file with
  `new OpenSSL.PKey.RSA(pem)`.
- **`display`, `maxAge`, `uiLocales` and `idTokenHint` have no effect**, as in the gem. `login_hint`,
  `ui_locales` and `claims_locales` are read from the request's parameters.

## Differences from the gem

- **The user info's `sub` must equal the ID token's.** OpenID Connect Core § 5.3.2 requires it, and the
  gem does not check it. The sign-in fails if they differ.
- **A callback with no `code` or `id_token` returns the failure response.** The gem runs the failure
  handler, drops its response and calls the app.
- **A `responseType` other than `"code"` and `"id_token"` always raises `KeyError`** in the callback. The
  gem lets one through, without checking an ID token, if the callback has a parameter of that name.
- **A `clientOptions.privateKey` that is a string raises.** The gem signs with it as an HMAC secret, even
  if it is a PEM key.
- **A token error whose body is not JSON leaves the body out.** The error has the status and `Unknown`. The
  gem puts the whole body in the message, which OmniAuth logs, and it could hold a token.
- **A token response whose `scope` is not a string is rejected**, as RFC 6749 § 5.1 requires. The gem does not
  check it.
- **Discovery does not follow redirects**, and an `https` issuer must list only `https` endpoints. An
  `http` issuer works if you configure it as `http`.
- **Mutual TLS and SAML assertions are not supported**, because `fetch` cannot send a client
  certificate and there is no option for the assertion. The `clientAuthMethod` values `"mtls"`,
  `"mtls_basic"` and `"saml2_bearer"`, and `clientOptions.certificate`, raise.
- **A timeout fails with `timeout`, and an unreachable provider with `failed-to-connect`.** The gem has
  both, but its HTTP client raises errors that it does not catch.
- **User info of type `application/jwt` is rejected.** The gem cannot read it either.
