# @blazetrails/omniauth-facebook

The port of the `omniauth-facebook` gem 11.0.0 (`OmniAuth::Strategies::Facebook`,
`vendor/omniauth-facebook/v11.0.0/`): sign in with Facebook, on top of
`@blazetrails/omniauth-oauth2`. RFC `0448-omniauth-facebook-gem-port` is the design.

## Usage

Import the package and mount the strategy with the app ID and secret:

```ts
import { Builder } from "@blazetrails/omniauth";
import "@blazetrails/omniauth-facebook";
import { Trails } from "@blazetrails/trailties";

Trails.application!.config.middleware.use(Builder, {}, (builder: Builder) => {
  builder.provider("facebook", "app_id", "app_secret", { scope: "email,user_birthday" });
});
```

With Devise, import the package and call
`config.omniauth("facebook", "app_id", "app_secret")`.

## Options

| Option                         | Default         |                                                                                                  |
| ------------------------------ | --------------- | ------------------------------------------------------------------------------------------------ |
| `scope`                        | `"email"`       | Permissions to ask for, separated by commas                                                      |
| `display`                      |                 | How Facebook shows the dialog: `page`, `popup` or `touch`                                        |
| `auth_type`                    |                 | `rerequest` to ask again for a refused permission, `reauthenticate` to ask for the password      |
| `config_id`                    |                 | The configuration ID of Facebook Login for Business                                              |
| `infoFields`                   | `"name,email"`  | The profile fields to ask the Graph API for                                                      |
| `locale`                       |                 | The locale of the profile, such as `cs_CZ`                                                       |
| `imageSize`                    |                 | The size of `info.image`: `square`, `small`, `normal`, `large`, or `{ width: 200, height: 200 }` |
| `secureImageUrl`               | `true`          | Whether `info.image` is an `https` URL                                                           |
| `callbackUrl` / `callbackPath` |                 | Another callback URL. Add it to the app's "Valid OAuth redirect URIs"                            |
| `clientOptions`                | Graph API v24.0 | To use another version, set both `site` and `authorizeUrl`                                       |

`display`, `scope`, `auth_type` and `config_id` may also come from the request:
`/auth/facebook?display=popup`. They keep Facebook's spelling because they are sent
as written.

## Auth hash

`info` has `nickname`, `email`, `name`, `firstName`, `lastName`, `image`,
`description`, `urls`, `location` and `verified`, without the ones that are empty.
`extra.rawInfo` is the Graph API's answer. Only the fields in `infoFields` are
returned, so ask for `first_name,last_name,…` to fill the rest.

## Signing in with Facebook's JavaScript SDK

`FB.login` sets a cookie, `fbsr_<app id>`, signed with the app secret. Request
`/auth/facebook/callback` after it, with no parameters: the strategy checks the
signature and signs the user in with the code in the cookie. `FB.init` needs
`cookie: true`.

The signature takes the place of the `state` check, for that one callback. A
callback that has a `code` parameter always has its `state` checked.

## Failures

Besides the failures of `@blazetrails/omniauth-oauth2`:

| Key                           |                                                                    |
| ----------------------------- | ------------------------------------------------------------------ |
| `no-authorization-code`       | There is no `code` parameter, and no cookie with a valid signature |
| `unknown-signature-algorithm` | The cookie names an algorithm other than `HMAC-SHA256`             |
