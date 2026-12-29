# @blazetrails/omniauth-auth0

The port of the `omniauth-auth0` gem 3.2.0 (`OmniAuth::Strategies::Auth0`,
`vendor/omniauth-auth0/v3.2.0/`): sign in with Auth0. It extends the strategy in
`@blazetrails/omniauth-oauth2`, and checks the ID token Auth0 returns. RFC
`0446-omniauth-auth0-gem-port` is the design.

## Use

Create a regular web application in Auth0 with the callback URL
`https://your-app.example/auth/auth0/callback`, then mount the strategy with its
client ID, secret and domain:

```ts
import { Builder } from "@blazetrails/omniauth";
import "@blazetrails/omniauth-auth0";
import { Trails } from "@blazetrails/trailties";

Trails.application!.config.middleware.use(Builder, {}, (builder: Builder) => {
  builder.provider(
    "auth0",
    process.env.AUTH0_CLIENT_ID,
    process.env.AUTH0_CLIENT_SECRET,
    process.env.AUTH0_DOMAIN,
    { authorizeParams: { scope: "openid profile email" } },
  );
});
```

Ask for the `openid` scope: the ID token's claims are checked only when the
sign-in asked for it.

### A private key in place of the secret

```ts
import { Builder } from "@blazetrails/omniauth";
import "@blazetrails/omniauth-auth0";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { Trails } from "@blazetrails/trailties";

Trails.application!.config.middleware.use(Builder, {}, (builder: Builder) => {
  builder.provider("auth0", process.env.AUTH0_CLIENT_ID, null, process.env.AUTH0_DOMAIN, {
    authorizeParams: { scope: "openid profile email" },
    clientAssertionSigningKey: new OpenSSL.PKey.RSA(process.env.AUTH0_SIGNING_KEY!),
  });
});
```

`clientAssertionSigningAlgorithm` is `RS256` unless it is set.

## Request parameters

`connection`, `connection_scope`, `prompt`, `screen_hint`, `login_hint`,
`organization`, `invitation` and `ui_locales` are passed on from the request to
Auth0. Anything else goes in `authorizeParams`.

## ID token checks

The signature must be RS256, by a key in the domain's `.well-known/jwks.json`,
or HS256, by the client secret. Then `iss`, `sub`, `aud`, `exp`, `iat`, `nonce`,
`azp`, `auth_time` (with `max_age`) and `org_id` or `org_name` (with
`organization`) are checked. A failed claim ends the sign-in with
`token-validation-error`.

## Auth hash

| Key                        | From                                                          |
| -------------------------- | ------------------------------------------------------------- |
| `uid`                      | `sub`                                                         |
| `info.name`                | `name`, or `sub` when there is none                           |
| `info.nickname`            | `nickname`                                                    |
| `info.email`               | `email`                                                       |
| `info.image`               | `picture`                                                     |
| `credentials.token`        | the access token                                              |
| `credentials.idToken`      | the ID token                                                  |
| `credentials.refreshToken` | the refresh token                                             |
| `extra.rawInfo`            | the ID token's claims, or `GET /userinfo` without an ID token |

## Differences from the gem

- The gem keeps one set of authorize parameters in the session and deletes it at
  the first callback, so a second tab's callback has no parameters to check its
  ID token against. Here each sign-in's parameters are kept under its `state`,
  for the last three sign-ins. A callback is checked against its own, and one
  with none stored fails with `token-validation-error`. So a sign-in that starts
  at the provider fails too, even with `providerIgnoresState`.
- The `Auth0-Client` header reports the gem's name and version and
  `RUBY_VERSION`, and no Rails version: the gem reads that from RubyGems, which
  trails does not port.
- trails has ruby-jwt 3 where the gem asks for 2. It decodes base64url strictly,
  so a signature that is not valid base64url raises `Base64DecodeError` rather
  than `VerificationError`.
