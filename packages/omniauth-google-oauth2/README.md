# @blazetrails/omniauth-google-oauth2

The port of the `omniauth-google-oauth2` gem 1.2.3
(`OmniAuth::Strategies::GoogleOauth2`, `vendor/omniauth-google-oauth2/v1.2.3/`):
sign in with Google. It extends the strategy in `@blazetrails/omniauth-oauth2`.
RFC `0451-omniauth-google-oauth2-gem-port` is the design.

## Use

Create an OAuth client in the Google Cloud console with the redirect URI
`https://your-app.example/auth/google_oauth2/callback`, then mount the strategy
with its ID and secret:

```ts
import { Builder } from "@blazetrails/omniauth";
import "@blazetrails/omniauth-google-oauth2";
import { Trails } from "@blazetrails/trailties";

Trails.application!.config.middleware.use(Builder, {}, (builder: Builder) => {
  builder.provider(
    "google_oauth2",
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    {
      scope: "email, profile, calendar",
      prompt: "select_account",
      imageAspectRatio: "square",
      imageSize: 50,
    },
  );
});
```

## Options

An option that is a parameter of Google's authorize request is spelled as the
parameter:

| Option                    | Default                     |                                                                                                                                                              |
| ------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `scope`                   | `email,profile`             | Separated by commas or spaces. A name other than `email`, `profile`, `openid` or a full URL gets the prefix `https://www.googleapis.com/auth/`               |
| `access_type`             | `offline`                   | `offline` asks for a refresh token                                                                                                                           |
| `prompt`                  |                             | `none`, `consent`, `select_account`                                                                                                                          |
| `login_hint`              |                             | An email address or a Google user ID                                                                                                                         |
| `hd`                      |                             | The Google Workspace domain a user must belong to: a string, an array, or a function (it may be async) that returns either. See [below](#limiting-by-domain) |
| `redirect_uri`            | the host and `callbackPath` | The callback URL to send, when the app cannot work it out by itself                                                                                          |
| `state`                   | random                      | A fixed `state`. Leave it unset: a value an attacker can guess is no protection against CSRF                                                                 |
| `include_granted_scopes`  |                             | `true` adds the scopes the user granted earlier                                                                                                              |
| `enable_granular_consent` |                             | `true` lets the user grant only some scopes                                                                                                                  |
| `openid_realm`            |                             | Sent as `openid.realm`                                                                                                                                       |

`request_visible_actions`, `device_id` and `device_name` are sent too.

The other options:

| Option                        | Default                |                                                                                                                                           |
| ----------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `authorizeOptions`            | all of the names above | The options to send in the authorize request                                                                                              |
| `overridableAuthorizeOptions` | all of the names above | The ones a parameter of the request to `/auth/google_oauth2` may replace. **Every one may, by default**: pass a shorter list to stop that |
| `authorizedClientIds`         | `[]`                   | Other client IDs whose tokens to accept, such as those of the app's mobile clients                                                        |
| `imageSize`                   |                        | The size of the profile picture: a number, or `{ width, height }`                                                                         |
| `imageAspectRatio`            |                        | `square` or `smart`                                                                                                                       |
| `skipJwt`                     | `false`                | `true` leaves `extra.idInfo` out. A caller's ID token is verified all the same                                                            |
| `jwtLeeway`                   | `60`                   | The clock difference to allow, in seconds, when checking an ID token                                                                      |

The options of `@blazetrails/omniauth-oauth2`, such as `pkce`, work too.

### Limiting by domain

`hd` in the authorize request is only a hint, so the callback checks the user's
domain again. A user of another domain, or of none, fails with
`invalid-credentials`, and `env["omniauth.error"].error` is `invalid-hd`.
`null` in the array lets in a user with no domain. `*` makes Google offer only
Workspace accounts, but the callback then accepts every user, as the gem does:
check `extra.rawInfo.hd` in the app if that matters.

## Signing in from a browser or mobile client

The callback also takes a credential that the client got from Google itself, as
form parameters or as a JSON body:

- `code`, with an optional `redirect_uri`. An AJAX request or a JSON body uses
  `postmessage` when it gives none.
- `access_token`, with an optional `id_token`. Google must say that the access
  token was issued to `clientId` or to one of `authorizedClientIds`. The ID token
  is kept only when Google signed it, its claims are valid, and it is for the same
  user as the access token. Otherwise it is dropped with a warning and the sign-in
  goes on without it. A `refresh_token` or an expiry is ignored.

There is no `state` in these requests, so they need `providerIgnoresState: true`.
That turns off the CSRF check of the browser sign-in too, so mount a second
strategy for them, under its own `name`, and protect its callback in the app.

Google's signing keys are cached for an hour, for the whole process.
`await GoogleOauth2.resetJwksCacheBang()` clears them.

## Auth hash

| Key                    | From                                                       |
| ---------------------- | ---------------------------------------------------------- |
| `uid`                  | `sub`                                                      |
| `info.name`            | `name`                                                     |
| `info.email`           | `email`, only when Google has verified it                  |
| `info.unverifiedEmail` | `email`                                                    |
| `info.emailVerified`   | `email_verified`                                           |
| `info.firstName`       | `given_name`                                               |
| `info.lastName`        | `family_name`                                              |
| `info.image`           | `picture`, with `imageSize` and `imageAspectRatio` applied |
| `info.urls.google`     | `profile`                                                  |
| `credentials.scope`    | the scopes that Google says the access token has           |
| `extra.idToken`        | the ID token                                               |
| `extra.idInfo`         | the claims of the ID token                                 |
| `extra.rawInfo`        | the whole user-info response                               |

A key with no value is left out.
