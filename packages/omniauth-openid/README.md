# @blazetrails/omniauth-openid

The port of the `omniauth-openid` gem 2.0.2 (`OmniAuth::Strategies::OpenID`) and
the `rack-openid` gem 1.4.2 (`Rack::OpenID`, `Rack::OpenID::SimpleAuth`). The
OpenID 2.0 protocol work that `ruby-openid` does in Ruby comes from the npm
[`openid`](https://www.npmjs.com/package/openid) package. RFC
`0399-omniauth-openid-via-npm` is the design.

This is OpenID 2.0, not OpenID Connect.

## Use

Import the package to register the strategy, then name it to the OmniAuth
builder as `open-id`:

```ts
import { Builder } from "@blazetrails/omniauth";
import "@blazetrails/omniauth-openid";
import { Trails } from "@blazetrails/trailties";

Trails.application!.config.middleware.use(Builder, {}, (builder: Builder) => {
  builder.provider("open-id");
});
```

A `POST /auth/open-id` asks for an identifier; `POST /auth/open-id?openid_url=…`
goes straight to the provider. To fix the identifier, and mount the strategy
under another name:

<!-- typecheck:setup
import type { Builder } from "@blazetrails/omniauth";
declare const builder: Builder;
-->

```ts
builder.provider("open-id", { name: "example", identifier: "https://openid.example.com/" });
```

The other options are `required`, `optional`, `immediate`, `trustRoot`,
`identifierParam` and `store`.

The middleware works without OmniAuth too:

<!-- typecheck:setup
import type { Builder } from "@blazetrails/rack";
declare const builder: Builder;
-->

```ts
import { OpenID } from "@blazetrails/omniauth-openid/rack/openid.js";
import { SimpleAuth } from "@blazetrails/omniauth-openid/rack/openid/simple-auth.js";

builder.use(SimpleAuth, "http://example.org");
```

`SimpleAuth` mounts `Rack::OpenID` itself. Both need a session middleware above
them.

## Stores

`store` is any object with `saveAssociation`, `loadAssociation` and
`removeAssociation` (the `Store` type in `rack/openid.js`). The default,
`Memory`, keeps associations in the process, so an app that runs more than one
process needs a shared store. ruby-openid's filesystem and memcache stores are
not ported.

A provider chooses its own handles, so two providers can use the same one. Key an
association by `provider.endpoint` and the handle: all three methods are given
the provider.

## Differences from the gems

- The default provider name, and so the callback path and the auth hash's
  `provider`, is `open-id`, where the gem has `open_id`. `open_id` and `openid`
  still find the strategy; pass `name: "open_id"` to keep the gem's routes.
- Option keys are camelCase: `:trust_root` is `trustRoot`.
- The failure messages are kebab-case: `connection-failed` and
  `invalid-credentials`.
- `openidResponse`, `sregUserInfo` and `axUserInfo` are async.
- As in Ruby, a Simple Registration or Attribute Exchange field that the
  provider did not sign is not used.
