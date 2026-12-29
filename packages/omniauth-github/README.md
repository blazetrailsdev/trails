# @blazetrails/omniauth-github

The port of the `omniauth-github` gem 2.0.1 (`OmniAuth::Strategies::GitHub`,
`vendor/omniauth-github/v2.0.1/`): sign in with GitHub, on top of
`@blazetrails/omniauth-oauth2`. RFC `0449-omniauth-github-gem-port` is the design.

## Usage

Register an OAuth app on GitHub with the callback URL
`https://<your host>/auth/github/callback`, then mount the strategy with its
client ID and secret:

```ts
import { Builder } from "@blazetrails/omniauth";
import "@blazetrails/omniauth-github";
import { Trails } from "@blazetrails/trailties";

Trails.application!.config.middleware.use(Builder, {}, (builder: Builder) => {
  builder.provider("github", process.env.GITHUB_KEY, process.env.GITHUB_SECRET, {
    scope: "user:email",
  });
});
```

`scope` is a comma-separated list, with no spaces. The options of
`@blazetrails/omniauth-oauth2` also apply.

## Email

- With `user` or `user:email` in the `scope` option, `info.email` is the account's
  primary address if GitHub has verified it, and `null` otherwise.
  `extra.allEmails` holds every address.
- Without either scope, `info.email` is the public address on the profile, which may be
  missing, and `extra.allEmails` is `[]`.

A `scope` parameter in the sign-in request changes what GitHub is asked for. It does not
change which of these two rules applies.

## GitHub Enterprise

Override all three `clientOptions`:

<!-- typecheck:setup
import type { Builder } from "@blazetrails/omniauth";
declare const builder: Builder;
-->

```ts
builder.provider("github", process.env.GITHUB_KEY, process.env.GITHUB_SECRET, {
  clientOptions: {
    site: "https://github.example.com/api/v3",
    authorizeUrl: "https://github.example.com/login/oauth/authorize",
    tokenUrl: "https://github.example.com/login/oauth/access_token",
  },
});
```

## Auth hash

| Key           |                                                               |
| ------------- | ------------------------------------------------------------- |
| `uid`         | The account's numeric ID, as a string                         |
| `info`        | `nickname`, `email`, `name`, `image`                          |
| `info.urls`   | `GitHub` (the profile page) and `Blog`                        |
| `credentials` | `token`, `expires`, and `refreshToken` and `expiresAt` if set |
| `extra`       | `rawInfo`, `allEmails` and the granted `scope`                |

The keys of `rawInfo` are spelled as GitHub sends them, such as `avatar_url`.
