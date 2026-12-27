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

| Option                    | Default                     |                                                                                                                                                |
| ------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `scope`                   | `email,profile`             | Separated by commas or spaces. A name other than `email`, `profile`, `openid` or a full URL gets the prefix `https://www.googleapis.com/auth/` |
| `access_type`             | `offline`                   | `offline` asks for a refresh token                                                                                                             |
| `prompt`                  |                             | `none`, `consent`, `select_account`                                                                                                            |
| `login_hint`              |                             | An email address or a Google user ID                                                                                                           |
| `hd`                      |                             | The Google Workspace domain to offer accounts of                                                                                               |
| `redirect_uri`            | the host and `callbackPath` | The callback URL to send, when the app cannot work it out by itself                                                                            |
| `state`                   | random                      | A fixed `state`. Leave it unset: a value an attacker can guess is no protection against CSRF                                                   |
| `include_granted_scopes`  |                             | `true` adds the scopes the user granted earlier                                                                                                |
| `enable_granular_consent` |                             | `true` lets the user grant only some scopes                                                                                                    |
| `openid_realm`            |                             | Sent as `openid.realm`                                                                                                                         |

`request_visible_actions`, `device_id` and `device_name` are sent too.

The other options:

| Option                        | Default                |                                                                                                                                           |
| ----------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `authorizeOptions`            | all of the names above | The options to send in the authorize request                                                                                              |
| `overridableAuthorizeOptions` | all of the names above | The ones a parameter of the request to `/auth/google_oauth2` may replace. **Every one may, by default**: pass a shorter list to stop that |
| `authorizedClientIds`         | `[]`                   | Other client IDs whose tokens to accept, such as those of the app's mobile clients                                                        |
| `imageSize`                   |                        | The size of the profile picture: a number, or `{ width, height }`                                                                         |
| `imageAspectRatio`            |                        | `square` or `smart`                                                                                                                       |
| `skipJwt`                     | `false`                | `true` leaves `extra.idInfo` out.                                                                                                         |
| `jwtLeeway`                   | `60`                   | The clock difference to allow, in seconds, when checking an ID token                                                                      |

The options of `@blazetrails/omniauth-oauth2`, such as `pkce`, work too.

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
