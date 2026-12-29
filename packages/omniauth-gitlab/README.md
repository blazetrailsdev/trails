# @blazetrails/omniauth-gitlab

The port of the `omniauth-gitlab` gem 4.2.0 (`OmniAuth::Strategies::GitLab`,
`vendor/omniauth-gitlab/v4.2.0/`): sign in with GitLab, on gitlab.com or a
self-hosted server. It extends the strategy in `@blazetrails/omniauth-oauth2`.
RFC `0450-omniauth-gitlab-gem-port` is the design.

## Use

Create an application in GitLab with the callback URL
`https://your-app.example/auth/gitlab/callback`, then mount the strategy with
its ID and secret:

```ts
import { Builder } from "@blazetrails/omniauth";
import "@blazetrails/omniauth-gitlab";
import { Trails } from "@blazetrails/trailties";

Trails.application!.config.middleware.use(Builder, {}, (builder: Builder) => {
  builder.provider("gitlab", process.env.GITLAB_KEY, process.env.GITLAB_SECRET, {
    scope: "read_user",
  });
});
```

GitLab picks the scope when none is given. The profile request needs `read_user`
or `api`.

### A self-hosted server

Set `clientOptions.site`. A server installed under a path keeps it:

```ts
import { Builder } from "@blazetrails/omniauth";
import "@blazetrails/omniauth-gitlab";
import { Trails } from "@blazetrails/trailties";

Trails.application!.config.middleware.use(Builder, {}, (builder: Builder) => {
  builder.provider("gitlab", process.env.GITLAB_KEY, process.env.GITLAB_SECRET, {
    clientOptions: { site: "https://example.com/gitlab" },
    redirectUrl: "https://your-app.example/auth/gitlab/callback",
  });
});
```

## Options

| Option               | Default                     |                                                                     |
| -------------------- | --------------------------- | ------------------------------------------------------------------- |
| `clientOptions.site` | `https://gitlab.com`        | The GitLab server                                                   |
| `redirectUrl`        | the host and `callbackPath` | The callback URL to send, when the app cannot work it out by itself |

The options of `@blazetrails/omniauth-oauth2`, such as `scope` and `pkce`, work
too.

## Auth hash

| Key             | From `GET api/v4/user` |
| --------------- | ---------------------- |
| `uid`           | `id`, as a string      |
| `info.name`     | `name`                 |
| `info.username` | `username`             |
| `info.email`    | `email`                |
| `info.image`    | `avatar_url`           |
| `extra.rawInfo` | the whole response     |
