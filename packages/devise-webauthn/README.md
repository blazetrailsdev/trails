# @blazetrails/devise-webauthn

[devise-webauthn](https://github.com/cedarcode/devise-webauthn) 0.6.0 for trails: users
of [Devise](../devise) sign in with a passkey, or with a password and a security key.
The checks themselves are in [`@blazetrails/webauthn`](../webauthn).

## Read this first

- **Some ways in skip the second factor.** Only signing in with a password asks for it.
  A password reset does not, unless you set `config.signInAfterResetPassword = false` in
  `config/initializers/devise.ts`. Nor do `omniauthable`, magic links, accepting an
  invitation, `rememberable` or your own `signIn(user)`. This is how the gem works too.
- **With the cookie session store, a challenge is not truly single use.** Whoever steals
  a session cookie and the response the browser sent with it can send both again. The
  sign count stops that for some security keys, but most synced passkeys always send 0.
  Keep challenges in the [cache](#where-challenges-are-kept) to refuse it.
- **A user with one-time codes and a security key is asked for both.** With
  `twoFactorAuthenticatable` from `@blazetrails/devise-two-factor` on the same model, the
  password and the code come first, then the key. A backup code stands in for the code,
  not for the key, so it does not help someone who lost their key.
- **This package replaces two parts of Devise**: its password strategy, and its sign-in
  page, which gets a passkey button. A scope without `passkeyAuthenticatable` then needs
  [a sign-in page of its own](#views-and-controllers), since the button has no route there.
- **With `@blazetrails/devise-i18n`, the sign-in page comes from whichever package loads
  last**, as with the gems. Import the one whose page you want second in
  `config/application.ts`. After `import "@blazetrails/devise-i18n"`, this package's page
  has the button, but is in English. Before it, the page is translated and has no button,
  so add a page of your own with `loginWithPasskeyFormFor` for the scopes that need one.
- **Failed keys do not count towards a `lockable` lock**, as in the gem. A locked user is
  still refused.

## Set up

Devise has to be in place. Then:

```sh
trails generate devise:webauthn:install
trails db:migrate
```

For a model other than `User`, add `--resource-name=admin`. The generator writes
`config/initializers/webauthn.ts`, the `WebauthnCredential` model and its migration, a
migration that adds `webauthn_id` to your users, and an import in
`app/javascript/entrypoints/application.js`. If you have no such file, add the import to
the entrypoint your layout loads:

```js
import "@blazetrails/devise-webauthn/webauthn.js";
```

Add the modules you want to the model:

<!-- typecheck:setup
import { Base as ApplicationRecord } from "@blazetrails/activerecord";
import type {} from "@blazetrails/devise";
import type {} from "@blazetrails/devise-webauthn";
-->

```ts
export class User extends ApplicationRecord {
  static {
    this.devise(
      "databaseAuthenticatable",
      "registerable",
      "recoverable",
      "rememberable",
      "validatable",
      "passkeyAuthenticatable",
      "webauthnTwoFactorAuthenticatable",
    );
  }
}
```

And set the origin that browsers see in `config/initializers/webauthn.ts`:

<!-- typecheck:setup
import { WebAuthn } from "@blazetrails/webauthn";
-->

```ts
WebAuthn.configure((config) => {
  config.allowedOrigins = ["https://yourapp.com"];
  config.rpName = "Your App Name";
});
```

## What users see

| Page                                            | What it does                                             |
| ----------------------------------------------- | -------------------------------------------------------- |
| `/users/passkeys/new`                           | Adds a passkey                                           |
| `/users/sign-in`                                | Signs in with a password or a passkey                    |
| `/users/second_factor_webauthn_credentials/new` | Adds a security key, which turns the second factor on    |
| `/users/two_factor_authentication/new`          | Asks for the second factor: a security key, or a passkey |

A user with any credential, passkey or security key, is asked for a second factor after
their password. Removing the last one turns it off again.

### Turning a security key into a passkey

`PATCH /users/second_factor_webauthn_credentials/:id` does it, for a key that can be found
without being named (`discoverable`) and that checked the user when it was added
(`uv_initialized`). Show the button only for those:

```erb
<% if (securityKey.discoverable && securityKey.uv_initialized) { %>
  <%= await buttonTo("Upgrade to passkey", secondFactorWebauthnCredentialPath("user", securityKey), { method: "patch" }) %>
<% } %>
```

## Where challenges are kept

In the session, unless you set another store in `config/initializers/webauthn.ts`:

<!-- typecheck:setup
import { Devise } from "@blazetrails/devise-webauthn";
-->

```ts
Devise.Webauthn.challengeStore = "cache";
```

`"cache"` uses `Trails.cache`, for 5 minutes, and deletes a challenge when it is used. Every
server process has to share it, so use Redis, Memcached or Solid Cache. With a `"null-store"`
no one can sign in with a key. `Devise.Webauthn.ChallengeStores.Cache` has `cache` and
`expiresIn` to change either. A class of your own works too: give it `write`, `isPending`
and `consume`.

## API clients and native apps

A client without a session cookie needs the `"cache"` store, and the user must not be
written to the session either. In `config/initializers/devise.ts`:

<!-- typecheck:setup
import { Devise } from "@blazetrails/devise";
-->

```ts
Devise.setup((config) => {
  config.skipSessionStorage = ["httpAuth", "paramsAuth"];
});
```

If the same scope also signs in browsers, set `request.env["devise.skip_storage"] = true`
on your API requests instead.

Send JSON with `Accept: application/json`. `publicKeyCredential` is the object your WebAuthn
library returns; keep its `clientExtensionResults`.

| Step                 | Request                                                             | Response                      |
| -------------------- | ------------------------------------------------------------------- | ----------------------------- |
| Sign-in options      | `POST /users/passkey_authentication_options`                        | request options               |
| Sign in              | `POST /users/sign-in` with `publicKeyCredential`                    | `201`                         |
| Registration options | `POST /users/passkey_registration_options`                          | creation options              |
| Add a passkey        | `POST /users/passkeys` with `name` and `publicKeyCredential`        | `201`, or `422` with `errors` |
| Remove a passkey     | `DELETE /users/passkeys/:id`                                        | `204`                         |
| Security key options | `POST /users/security_key_registration_options`                     | creation options              |
| Add a security key   | `POST /users/second_factor_webauthn_credentials`, with the same two | `201`, or `422` with `errors` |
| Remove one           | `DELETE /users/second_factor_webauthn_credentials/:id`              | `204`                         |

A user with a second factor signs in with three requests:

1. `POST /users/sign-in` with the email and password answers `401` with `error` and
   `twoFactorToken`.
2. `POST /users/security_key_authentication_options` with `twoFactorToken` answers the
   request options.
3. `POST /users/two_factor_authentication` with `twoFactorToken` and `publicKeyCredential`
   answers `201`.

The token lasts 5 minutes, is read only from the request body, and is filtered from logs. It
is in the `401` only when the session is skipped as above. A native app has no browser
origin: add `"android:apk-key-hash:…"` to `config.allowedOrigins`, and set `config.rpId`.

## Pages inside another site's frame

A browser lets a frame from another site use a passkey only if the page around it allows
`publickey-credentials-get`. The response then says so, but `@blazetrails/webauthn` accepts it
all the same: **the outer site is not checked by default**, as in the gem. To check it, turn
that on and name the sites that may frame your pages:

```ts
import { WebAuthn } from "@blazetrails/webauthn";

WebAuthn.configure((config) => {
  config.verifyCrossOrigin = true;
  config.allowedTopOrigins = ["https://partner.example.com"];
});
```

A response from a frame on any other site then fails verification.

## Views and controllers

Copy the views, or only some of them:

```sh
trails generate devise:webauthn:views
trails generate devise:webauthn:views users -v passkeys
```

The forms are helpers, for a scope or a record:

```erb
<%= await loginWithPasskeyFormFor("user", (form) => { %>
  <%= form.submit("Log in with passkeys") %>
<% }) %>
```

`passkeyCreationFormFor`, `securityKeyCreationFormFor` and `loginWithSecurityKeyFormFor` work
the same way.

Copy the controllers, then name yours in the routes:

```sh
trails generate devise:webauthn:controllers users
```

<!-- typecheck:setup
import type {} from "@blazetrails/devise";
import { Trails } from "@blazetrails/trailties";
-->

```ts
Trails.application!.routes().draw(function () {
  this.deviseFor("users", { controllers: { passkeys: "users/passkeys" } });
});
```

Browsers show the name from `webauthnUserName()` when the user picks a passkey. It is the
first authentication key with a value, such as the email. Override it in the model to show
something else, and never answer a blank string: browsers refuse one.

### In the browser

The script defines `<webauthn-create>` and `<webauthn-get>`, and is the gem's own file,
unchanged. An error from the browser's prompt is shown with `alert()`, unless you handle it:

```js
document.addEventListener("webauthn:prompt:error", (event) => {
  event.preventDefault();
  const { error, action } = event.detail; // action is "create" or "get"
  if (error.name !== "NotAllowedError") console.error(action, error);
});
```

`webauthn:unsupported` is sent when the browser has no WebAuthn, so you can hide the form.

## Testing

`@blazetrails/webauthn/fake-client.js` answers options without a browser. In Chromium,
`@blazetrails/devise-webauthn/webauthn/test/authenticator-helpers` adds a virtual
authenticator to a Playwright page, and needs `playwright-core`.

## Coming from Rails

The columns and their contents are the same, so existing passkeys and security keys go on
working with no change to a row. What differs:

- JSON clients send `publicKeyCredential` and `twoFactorToken`, not `public_key_credential`
  and `two_factor_token`. An app written for a Rails server has to change both, and forms you
  wrote by hand have to change the first.
- The sign-in page is `/users/sign-in`.
- Enum values and columns stay `first_factor` and `sign_count`; the scopes are `firstFactor()`
  and `secondFactor()`.
