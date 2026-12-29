# @blazetrails/omniauth-entra-id

The port of the `omniauth-entra-id` gem 3.1.1 (`OmniAuth::Strategies::EntraId`),
from `pond/omniauth-entra-id` at commit
`ba24e3d40f489a6eee158d91d604949d7e9e3847`, because 3.1.1 has no tag. Sign in
with Microsoft Entra ID, which used to be Azure Active Directory. It extends the
strategy in `@blazetrails/omniauth-oauth2`. RFC
`0447-omniauth-entra-id-gem-port` is the design.

## Use

Register an application in Entra ID with the redirect URI
`https://your-app.example/auth/entra_id/callback`, then mount the strategy:

```ts
import { Builder } from "@blazetrails/omniauth";
import "@blazetrails/omniauth-entra-id";
import { Trails } from "@blazetrails/trailties";

Trails.application!.config.middleware.use(Builder, {}, (builder: Builder) => {
  builder.provider("entra_id", {
    clientId: process.env.ENTRA_CLIENT_ID,
    clientSecret: process.env.ENTRA_CLIENT_SECRET,
    tenantId: process.env.ENTRA_TENANT_ID,
  });
});
```

### A certificate instead of a secret

Set `certificatePath` to a PKCS #12 file with an RSA key and no password, and
leave `clientSecret` out. `tenantId` is then required. Each token request is
signed with the key, and the signature is good for five minutes.

### A tenant for each request

Pass a class instead of options. It is built with the strategy for each request,
and its members have the names of the options. They can be fields, getters or
methods:

```ts
import { Builder } from "@blazetrails/omniauth";
import type { EntraId, TenantProvider } from "@blazetrails/omniauth-entra-id";
import { Trails } from "@blazetrails/trailties";

class MyTenantProvider implements TenantProvider {
  clientId = process.env.ENTRA_CLIENT_ID!;
  clientSecret = process.env.ENTRA_CLIENT_SECRET!;

  constructor(private strategy: EntraId) {}

  get tenantId() {
    return this.strategy.request().host === "a.example" ? "tenant-a" : "tenant-b";
  }
}

Trails.application!.config.middleware.use(Builder, {}, (builder: Builder) => {
  builder.provider("entra_id", MyTenantProvider);
});
```

## Options

| Option                       | Default                             |                                                                   |
| ---------------------------- | ----------------------------------- | ----------------------------------------------------------------- |
| `clientId`                   |                                     | The application's ID                                              |
| `clientSecret`               |                                     | Its secret. It is used when `certificatePath` is set too          |
| `certificatePath`            |                                     | The PKCS #12 file to sign with                                    |
| `tenantId`                   | `common`                            | A tenant ID, `common`, `organizations`, `consumers` or `adfs`     |
| `baseUrl`                    | `https://login.microsoftonline.com` | The server, for a national cloud or AD FS                         |
| `tenantName`, `customPolicy` |                                     | Both together select Azure AD B2C                                 |
| `adfs`                       | `false`                             | Use the endpoints of an AD FS server. In a class, `isAdfs`        |
| `scope`                      | `openid profile email`              | Set here, it wins over a `scope` parameter in the sign-in request |
| `authorizeParams`            |                                     | More parameters for the authorize URL, such as `prompt`           |
| `domainHint`                 |                                     | Sent as `domain_hint`                                             |
| `ignoreTid`                  | `false`                             | Leave the tenant out of `uid`. In a class, `isIgnoreTid`          |
| `jwtLeeway`                  | `60`                                | The clock difference to allow, in seconds                         |

The options of `@blazetrails/omniauth-oauth2`, such as `pkce`, work too. A
`prompt` parameter in the sign-in request replaces the one in `authorizeParams`,
and a `scope` parameter replaces the default scope or a class's `scope`.

## Auth hash

| Key              | From the ID token                            |
| ---------------- | -------------------------------------------- |
| `uid`            | `tid` followed by `oid`, or `oid` on its own |
| `info.name`      | `name`                                       |
| `info.email`     | `email`                                      |
| `info.nickname`  | `unique_name`                                |
| `info.firstName` | `given_name`                                 |
| `info.lastName`  | `family_name`                                |
| `extra.rawInfo`  | every claim                                  |

## What is checked, and what is not

The ID token's audience, expiry and start time are checked. Its issuer is
checked against the tenant, except for `common`, `adfs` and no tenant. The gem
behaves as follows, and the port keeps it:

- **The access token's claims win.** When the access token is a JWT, its claims
  replace the ID token's after the ID token is checked, `oid` and `tid`
  included. The access token's claims are not checked.
- **There is no nonce.** None is sent or checked.
- **A missing `exp` or `nbf` passes.** Each is checked only when it is there.
- **`organizations` rejects ordinary tokens.** The issuer is compared with a URL
  ending in `organizations/v2.0`, and Entra ID puts the user's own tenant there.
- **The ID token's signature is not checked.** The token comes straight from the
  token endpoint over TLS.
- **`common` accepts every tenant.** It is the default. Check `tid` in
  `extra.rawInfo` if only some tenants may sign in.
