# @blazetrails/omniauth-oauth2

The port of the `omniauth-oauth2` gem 1.10.2 (`OmniAuth::Strategies::OAuth2`,
`vendor/omniauth-oauth2/v1.10.2/`): the abstract OAuth 2 strategy that provider
strategies extend. Requests go through `@blazetrails/oauth2`. RFC
`0413-omniauth-oauth2-gem-port` is the design.

## Writing a strategy

Extend `OAuth2`, name the provider, and say where the user's details come from:

```ts
import { OAuth2 } from "@blazetrails/omniauth-oauth2";

export class Example extends OAuth2 {
  private _rawInfo?: Record<string, unknown>;

  async rawInfo(): Promise<Record<string, unknown>> {
    return (this._rawInfo ??= (await (await this.accessToken!.get("/me")).parsed()) as Record<
      string,
      unknown
    >);
  }
}

Example.option("name", "example");
Example.option("clientOptions", { site: "https://api.example.com" });
Example.uid(async function () {
  return (await this.rawInfo())["id"];
});
Example.info(async function () {
  const { name, email } = await this.rawInfo();
  return { name, email };
});
Example.extra(async function () {
  return { rawInfo: await this.rawInfo() };
});
```

Mount it with the client ID and secret:

```ts
import { Builder } from "@blazetrails/omniauth";
import { OAuth2 } from "@blazetrails/omniauth-oauth2";
import { Trails } from "@blazetrails/trailties";

class Example extends OAuth2 {}
Example.option("name", "example");

Trails.application!.config.middleware.use(Builder, {}, (builder: Builder) => {
  builder.provider(Example, "client_id", "client_secret", { scope: "email", pkce: true });
});
```

## Options

| Option                 | Default              |                                                                      |
| ---------------------- | -------------------- | -------------------------------------------------------------------- |
| `clientOptions`        | `{}`                 | Options for `OAuth2.Client`: `site`, `authorizeUrl`, `tokenUrl`, …   |
| `authorizeParams`      | `{}`                 | Extra parameters for the authorize URL                               |
| `authorizeOptions`     | `["scope", "state"]` | Options that are also sent as authorize parameters                   |
| `tokenParams`          | `{}`                 | Extra parameters for the token request                               |
| `tokenOptions`         | `[]`                 | Options that are also sent as token parameters                       |
| `authTokenParams`      | `{}`                 | Options for `OAuth2.AccessToken`, such as `mode: "query"`            |
| `providerIgnoresState` | `false`              | Skips the `state` check. Only for a provider that does not return it |
| `pkce`                 | `false`              | Sends a PKCE challenge                                               |

Names listed in `authorizeOptions` and `tokenOptions` are sent as written, so
spell them as the provider does: `authorizeOptions: ["login_hint"]` with
`login_hint: "…"`. Each may be a function of the Rack env.

Up to three sign-ins can be in progress at once in one session, for example in
several tabs.

A failed callback goes to `OmniAuth.config().onFailure()` with one of
`csrf-detected`, `invalid-credentials`, `timeout`, `failed-to-connect`,
`missing-client-id`, or the provider's own error.
