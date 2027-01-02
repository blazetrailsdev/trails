# Devise gallery

One app with a page for each ported Devise plugin. A page explains what its
plugin adds and lets you go through the whole flow.

The index lists every plugin the gallery covers. The pages are the classic account, with ten of
Devise's modules, sign in with Developer, magic links, invitations, two-factor sign-in, passkeys, the
strict account, the everything account, the language switcher, how mail opens, and the setup code for ten OmniAuth packages.

It also runs in the [playground](https://blazetrails.dev/playground/#app=devise), with nothing to
install.

## Run it

Build the workspace once from the repo root (`pnpm install && pnpm build`). Then,
from this directory:

```sh
bin/trails db:prepare   # creates the database, and seeds the first teammate and the admin
bin/trails server   # or `pnpm dev`; serves on :3000
pnpm test           # vitest: HTTP integration tests
pnpm build          # bin/trails build: compile the views and type-check the app
pnpm typecheck      # the same, and type-check providers/
```

`app/javascript/entrypoints/application.js` imports the browser script of
`@blazetrails/devise-webauthn`, and the layout loads it. Vite builds it on the first request in
development and in tests. For production, run `bin/trails vite:build` before you start the server.

`config/application.ts` imports that package before `@blazetrails/devise-i18n`, whose sign-in page
then wins. The package's own page has a passkey button, which fails for an account type without
`passkeyAuthenticatable`.

## Why there are seven account types

Each plugin is easier to see alone, so each page gets its own model and its own sign-in:

| Model           | Page                                    | Why it is separate                                                                                       |
| --------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `User`          | Classic account, Sign in with Developer | Devise allows `omniauthable` on one model only, and this is the one                                      |
| `Member`        | Magic link                              | Signs in with an emailed link, through a sessions controller that asks for no password                   |
| `Teammate`      | Invitations                             | Has no sign-up: an account starts with an invitation                                                     |
| `TwoFactorUser` | Two-factor account                      | Must not have `databaseAuthenticatable`, which signs in with a password alone                            |
| `PasskeyUser`   | Passkeys                                | Has `databaseAuthenticatable`, and a key as its second factor, not a code                                |
| `Admin`         | Strict account                          | Has no sign-up, and `secureValidatable`, from devise-security, takes the place of Devise's `validatable` |
| `Everything`    | Everything account                      | Has a module from every plugin, and the [code that makes that safe](#the-everything-account)             |

Every page shows who is signed in to each. On an account type's own page, its account is in "Try it",
which then comes first. Signing out of one leaves the others signed in.

## The classic account

`User` lists every Devise module. You can sign up,
confirm the email, reset a forgotten password, change the email or password, lock the
account and unlock it, and delete it. Each step that sends mail opens the message, and its
link carries on from there. The page also shows what `trackable` recorded.

A session times out after 30 minutes and a lock after an hour, so the page has two demo
buttons that save the wait:

| Button               | What it changes                          | What Devise does next           |
| -------------------- | ---------------------------------------- | ------------------------------- |
| Pretend I was idle   | `last_request_at` in your Warden session | Times out on your next click    |
| Let the lock run out | `locked_at` on the account               | Allows a sign-in without a link |

A session kept by "Remember me" does not time out.

"Let the lock run out" works while signed out, so it must know which account is yours.
`config/initializers/demo.ts` notes, in the session, the account that your own wrong
password has just locked, and when. The button ends that lock and no other.

## Sign in with Developer

OmniAuth's `developer` strategy is a form that stands in for another service. It checks nothing, so
`config/initializers/devise.ts` adds it only outside production. **Never use it in production.**

`Users::OmniauthCallbacksController#developer` runs when the visitor comes back:

| The visitor                                  | What happens                                   |
| -------------------------------------------- | ---------------------------------------------- |
| Gives a new email                            | Gets a new account, and is signed in to it     |
| Gives an email that has signed in here       | Is signed in to that account                   |
| Is already signed in                         | Has the email linked to their account          |
| Gives the email of an account not linked yet | Is refused: nothing proves the email is theirs |
| Gives no email                               | Comes back to the page, with Devise's message  |

`omniauth-rails-csrf-protection` refuses to start a sign-in without the page's authenticity token,
and OmniAuth takes only a `POST`. The controller skips its own token check for `failure`, which runs
on the refused request itself.

## Magic links

`Member` has no password. Signing up or in sends a link, which opens with the message.

- **Sign-up sends a link too.** Devise would sign a new account in at once.
  `Members::RegistrationsController` sends the link instead, so that the email is proven first.
- **Views without a password field** are in `app/views/members/`. `scopedViews` makes Devise look
  there first, and the other account types keep the views they had.
- **"Remember me"** is ticked when asking for the link, and the link carries it. `Member` has a
  `remember_token` column for it, since Devise otherwise uses the password.
- **A link works more than once** until it expires, after 20 minutes.
- **The log hides the token**, because `config/application.ts` lists `token` in `filterParameters`.

"Make an expired link" signs out, and shows a link that ran out a minute ago.

## Invitations

`Teammate` has no sign-up. `db/seeds.ts` creates the first one, and the page shows its email
and password. It invites the rest: the message opens, and its link leads to a page that sets
a password, or declines. The page lists each invitation sent as pending, accepted or expired.

- **One browser, one teammate.** Following a link while the person who invited is signed in
  leads back to the page, which says to sign out first. The words are in
  `config/locales/teammates.en.ts`: Devise looks for a message under the account type first.
- **Declining.** The gem has a route for it but no link, so
  `app/views/teammates/invitations/edit.html.tse` adds one below the gem's own form.
- **Resending.** The gem would keep the earlier link working beside the new one.
  `InvitationsController#resend` withdraws the first, so a person has one invitation. It
  uses one of the three that each teammate can send, as any invitation does.

| Button             | What it changes                                          | What Devise does next           |
| ------------------ | -------------------------------------------------------- | ------------------------------- |
| Age the invitation | The invitation's dates, to `inviteFor` ago               | Refuses the link                |
| Reset this account | The seeded teammate's password, and its invitations left | Allows a sign-in, and an invite |

"Reset this account" works while signed out. Production has neither the button nor the
seeded teammate, since its password is on the page: create the first one in the console.

## Two-factor sign-in

A `TwoFactorUser` signs in with a password alone until two-factor is on. The gem has no screens,
so `TwoFactorController` supplies them:

| Step               | What happens                                                                    |
| ------------------ | ------------------------------------------------------------------------------- |
| Set up two-factor  | Saves a new secret, and shows it as a QR code that `@blazetrails/rqrcode` draws |
| Turn on two-factor | Checks a code, then shows the backup codes, once                                |
| Sign in            | Takes a code, or a backup code, in the same form as the password                |
| Turn off           | Takes a code too, so that an unattended browser is not enough                   |

- **Never add `databaseAuthenticatable` to the model.** A password alone would then sign in.
- **Other ways in skip the code**, such as a magic link, OmniAuth or "Remember me". The model has none
  of them. It sets `signInAfterResetPassword` to false, since a password reset would skip it too.
- **One message for a wrong password and a wrong code**, in `config/locales/two-factor-users.en.ts`.
- **Five wrong tries lock the account**, at sign-in or turning two-factor off. The gem tries both modules,
  so each counts twice, and `maximumAttempts` is 10. From 9, the module that
  does not match locks the account before the right code is accepted. A blank password with a right code
  counts once, not twice, so it can lead there. The sign-in form requires a password, but a request
  that skips the form can still send a blank one.
- **The log hides the code**, because `config/application.ts` lists `otp` in `filterParameters`.

"Show my code" stands in for an authenticator app. It works while signed out, for the last account
that pressed it while signed in, in that browser. **Never copy it to a real app.**

`otp_secret` is encrypted. **The keys in `config/example-encryption-keys.ts` are examples**, for
development, tests and the playground: they are public, so they protect nothing. In production, run
`bin/trails db:encryption:init`, and put the keys it prints in the app's credentials with
`bin/trails credentials:edit`. Without them, setting up two-factor fails.

## Passkeys

A `PasskeyUser` signs up with a password, adds a passkey, and from then on signs in with it alone.
`devise-webauthn` brings the controllers and the browser's script, and `webauthn` checks the answers.

Passkeys work only over HTTPS or on `localhost`, and never on an IP address: in development, open
`http://localhost:3000`. To try them without a fingerprint reader or a security key, use the virtual
authenticator in Chrome's developer tools. The page lists the steps.

- **The origin must match exactly.** `config/initializers/webauthn.ts` builds it from
  `actionMailer.defaultUrlOptions`, the address that links in messages lead to. If you serve the app
  on another port or domain, change it there. In the playground it is the playground's own address,
  so passkeys do not work for a guest of a shared app, who has another one.
- **Challenges are in the cache, not the session.** The session is a cookie, and the server cannot make a
  cookie work only once: whoever steals it and the browser's answer could send both again. The cache deletes
  a challenge when it is used. Every server process must share that cache. Development and the playground
  have one process, with a `":memory_store"`. Production has the default file store, which is enough on one machine.
- **Sign counts do not replace that.** Most synced passkeys always send 0, which turns the check off.
- **A passkey outlives its account.** Removing it here, deleting the account or resetting the playground
  leaves it on the visitor's device, where signing in with it is refused. The page says where to delete it.
- **The gem replaces Devise's password strategy**, for every account type. The others sign in as before, which
  `test/integration/passkeys.test.ts` checks for each that has a password.
- **When the browser's prompt fails**, the gem calls `alert()`. `app/javascript/passkey-prompts.js`
  writes the reason under the button instead, in the visitor's language. It is imported before the
  gem's script, which reports a browser without passkeys as soon as it loads.
- **The views are the app's own**, in `app/views/passkey-users/`, since the gem's are in English only.
  The two controllers in `app/controllers/passkey-users/` change only where the visitor goes next.

### The second factor

`webauthnTwoFactorAuthenticatable` asks for a key after the password:

| The account has                 | Its password                | Its passkey     |
| ------------------------------- | --------------------------- | --------------- |
| No key                          | Signs in                    |                 |
| A security key, a passkey, both | Leads to a page for the key | Signs in, alone |

- **Any key turns it on, a passkey included**, and removing the last one turns it off.
- **A security key can become a passkey** if it kept the account (`discoverable`) and checked the visitor
  when it was added (`uv_initialized`). The gem asks security keys not to keep the account, so most cannot.
- **Only the password asks for the key.** A password reset would sign in without it, so the model sets
  `signInAfterResetPassword` to false. It has no other way in that would.
- **There are no backup codes**, unlike [two-factor sign-in](#two-factor-sign-in). Add a second key. To help
  someone who lost them all, check who they are, and run
  `await (await PasskeyUser.findByBang({ email })).webauthnCredentials.destroyAll()` in the console.
- **Failed keys do not count towards a lock.** The step after the password lasts five minutes.

## The strict account

`Admin` uses all seven `devise-security` modules:

| Module                 | What it does                                                                  |
| ---------------------- | ----------------------------------------------------------------------------- |
| `secureValidatable`    | Has rules on what a password contains, and refuses one that is the email      |
| `passwordExpirable`    | Asks for a new password after 3 months                                        |
| `passwordArchivable`   | Refuses the current password and the 5 before it                              |
| `sessionLimitable`     | Ends the earlier session when the account signs in again                      |
| `expirable`            | Refuses an account that nobody has used for 90 days                           |
| `securityQuestionable` | Asks for a security answer and a captcha before it sends an unlock message    |
| `paranoidVerification` | Holds a signed-in account back until it enters a code that an admin passes on |

It has no sign-up. `db/seeds.ts` creates one admin, and the page shows its email, password,
security question and answer.

| Button                    | What it changes                                     | What Devise does next                    |
| ------------------------- | --------------------------------------------------- | ---------------------------------------- |
| Expire my password        | `password_changed_at`, and the session's note of it | Sends you to a form for a new password   |
| Sign in on another device | `unique_session_id` on the account                  | Ends this session on your next click     |
| Expire my account         | `last_activity_at`, then signs out                  | Refuses the next sign-in                 |
| Ask me for a code         | `paranoid_verification_code` on the account         | Asks for the code before the page opens  |
| Reset this account        | Deletes the admin and creates it again              | Allows a sign-in with the first password |

- **An expired password or a pending code holds back two pages only**, this one and the everything account's.
  devise-security would hold back every page of an app. `ApplicationController` turns that off, and the
  controllers of those two turn it on again, so that neither account can lock the rest of the gallery.
- **devise-security holds back HTML pages only.** A request for JSON, or one with only
  `Accept: */*`, as `curl` sends, gets through. An app with an API needs its own check there.
- **devise-security looks for an expired password at sign-in**, and notes it in the session. The
  button therefore sets that note as well as the date.
- **The unlock form checks two things.** `securityQuestionForUnlock` adds `checkSecurityQuestion` and
  `checkCaptcha` to `Devise::UnlocksController`, and both must pass. It does so for every account
  type, so `Users::UnlocksController` replaces them with methods that do nothing. `User` and
  `TwoFactorUser` both use it.
- **The captcha is the app's own.** devise-security calls `isValidCaptcha` if the app has one, and
  refuses every request if not. Here the form shows a sum, its answer waits in the session, and
  `ApplicationController#isValidCaptcha` takes it out. A real app needs a stronger one: a program
  can solve the sum, and since the session is a cookie, sending an earlier cookie again brings its
  sum back.
- **The answer is checked before the captcha**, as in devise-security, and each has its own alert.
  So answers can be guessed without solving a sum.
- **Security answers are stored in plain text** by devise-security, so anyone who can read the
  database can read them. `filterParameters` hides them, and the codes, in logged requests.
- **A code lasts for 5 attempts.** The fifth is not checked, even if it is right: it replaces the
  code. The form counts the wrong ones, and its "Show me the code" button shows the code that works
  now. Production draws neither button, as an admin would pass the code on.
- **A wrong code gets the "Verification code accepted" notice too**, as in the gem, but does not open
  the page. The strict account sends the visitor back to the form, which hides the notice. After
  opening `/admins/verification-code` directly, a wrong code leads to the index, which shows it.
- **Losing the session signs out every account type**, since `sessionLimitable` clears the whole
  session. `SessionLocale` puts the chosen language back.
- **"Reset this account"** works while signed out, locked or expired. The seeds and the button share
  `SeededAdmin.restore`. A new record has no earlier passwords, so the first one is accepted
  again, and no code is pending. Production has neither the button nor the admin: create the first one in the console.

## The everything account

`Everything` has 21 modules, from every plugin. The plugins do not know about each other, so without
more code a magic link, OmniAuth or an invitation signs in past the second factor, and any password is
accepted. Ruby does the same. This is the code that fixes it:

| Where                                     | What it does                                                                                                                                                                            |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `isPasswordRequired` on the model         | Puts back the password rules, which `magicLinkAuthenticatable` switches off                                                                                                             |
| `isSecondFactorEnabled` on the model      | Asks for a code or a key, not both: with codes on, no key is asked for                                                                                                                  |
| `signInAfterResetPassword: false`         | A password reset does not sign in                                                                                                                                                       |
| `maximumAttempts: 10`                     | Locks after five bad passwords, since two strategies count each                                                                                                                         |
| `config/initializers/everything.ts`       | Refuses a sign-in that did not ask for the second factor the account has, the app's own `signIn` included. It runs before the gems' hooks, one of which ends sessions in other browsers |
| `endRememberMe`, on the model and the key | Turning on a second factor ends the "Remember me" cookies made before it                                                                                                                |
| `config/initializers/devise.ts`           | Leaves Devise's order of strategies, so that a magic link is not counted as a bad password                                                                                              |

What each way in does, which `test/integration/everything.test.ts` checks:

| Way in            | With codes on | With a key        |
| ----------------- | ------------- | ----------------- |
| Password          | Refused       | Asked for the key |
| Password and code | Signed in     | Asked for the key |
| Backup code       | Signed in     | Asked for the key |
| Passkey           | Signed in     | Signed in         |
| "Remember me"     | Signed in     | Signed in         |
| Magic link        | Refused       | Refused           |
| OmniAuth          | Refused       | Refused           |
| Invitation        | Refused       | Refused           |
| Password reset    | Not signed in | Not signed in     |

A locked, unconfirmed or expired account is refused whichever way it comes, except that accepting an
invitation confirms it. An expired password signs in, and is then asked for a new one.

### Signing in with any provider

`User` has one `provider` and one `uid` column, so it remembers one login. `Everything` has an `identities`
table, with a row for each, unique on the provider and its ID.
`Everythings::OmniauthCallbacksController` has a method for each provider, and the rules are the same for all:

| A login that is                    | For a visitor                                                     | For someone signed in                 |
| ---------------------------------- | ----------------------------------------------------------------- | ------------------------------------- |
| Linked already                     | Signs in, whatever its email is now, unless a second factor is on | Refused, if it is another account's   |
| New, with an email nobody here has | Gets a new account                                                | Linked, once they give their password |
| New, with the email of an account  | Refused: sign in to it first, then link                           | Linked, once they give their password |
| New, with no email                 | Is asked for one, then gets a new account                         | Linked, once they give their password |

- **Who checked the email.** A new account can sign in at once only if the provider says that it checked the
  address. Otherwise Devise sends a confirmation message first:

  | Provider  | What says so                                                          |
  | --------- | --------------------------------------------------------------------- |
  | GitHub    | `verified` on that address in `extra.allEmails`                       |
  | GitLab    | `confirmed_at` in `extra.rawInfo`                                     |
  | Facebook  | Nothing                                                               |
  | Developer | Nothing, as anybody can fill in the form                              |
  | Nobody    | The visitor typed the email here, since the provider did not send one |

- **A mistyped email can be corrected.** Until the account is confirmed, the same login replaces it: with the email
  the provider sends now, if that differs or has been checked since, or with one that the visitor types again.
- **Resetting the password of an unconfirmed account unlinks its logins.** Somebody could sign up with a login of
  their own and your email. Your reset then shuts them out, as it does someone who signed up with a password.
  Confirming such an account first lets them in, so its page lists the linked logins: unlink any that is not yours.
- **A login waits in the session** for that password or email, for ten minutes. `PendingLogin` notes whose it is,
  so the next person to sign in on that browser cannot link it. A wrong password counts towards the lock.
- **A new account has a password nobody knows**, which always passes `secureValidatable`, and
  `has_generated_password` says so. It never expires, as the form for a new one would ask for it.
  "Email me a link to set a password" sends Devise's message for a forgotten password, and signs out, because
  Devise opens that link only to a visitor.
- **A second factor turns linked logins off**, and any passkey, security key or code is one. The table
  [above](#the-everything-account) has every way in.
- **The last way in cannot be removed.** A password and a passkey count as one. So does a linked login, if no second
  factor would be left and its provider is still set up. `Everythings::PasskeysController` holds the gem's "Remove" to
  the same rule.
- **Adding a security key can still shut you out**, if nobody knows the password: the key needs one before it, and your
  linked logins stop. Set a password before you add a key. Afterwards, "Forgot your password?" sets one.

`config/initializers/omniauth.ts` sets up the providers. Developer needs no keys, and is not in production. Each of
the others is loaded, and gets its button, only when both its keys are set where the server starts:

| Provider | Keys                                       | Callback URL to register              |
| -------- | ------------------------------------------ | ------------------------------------- |
| GitHub   | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | `/everythings/auth/github/callback`   |
| GitLab   | `GITLAB_APPLICATION_ID`, `GITLAB_SECRET`   | `/everythings/auth/gitlab/callback`   |
| Facebook | `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`   | `/everythings/auth/facebook/callback` |

**Live sign-in is not tested.** `test/integration/identities.test.ts` checks the rules above for these three with
OmniAuth's test mode and answers made up to look like theirs. It also checks where each button leads. Nobody has
signed in with a real account.

Devise draws OmniAuth's routes for one model, and here that is `User`. `Everything` is `omniauthable` too, but its
`deviseFor` skips those routes, and `config/routes.ts` writes them out. They start with `/everythings`, set as each
provider's `pathPrefix`, because Devise picks the controller for a failed sign-in from the path.

So far its page covers providers only. The rest is on Devise's own pages, such as `/everythings/sign-in`, which has
no field for a code. An expired password or a pending code holds back its page, as on the strict account.
`db/seeds.ts` creates `katherine@example.com` outside production, linked to Developer.

## Languages

The buttons at the top of each page switch between the five languages in
`config.i18n.availableLocales`. No other locale file is loaded.

- **The choice is in the session**, and `config/initializers/session-locale.ts` reads it there. It is a
  middleware around Warden, not the usual `aroundAction`. Devise authenticates before that callback
  runs, and Warden answers after it, so some refusals would be in English.
- **Where the words come from.** `devise-i18n`, `devise-invitable` and `devise-security` bring their
  own, and `trails-i18n` has the general validation messages, dates and durations.
  `config/locales/devise-passwordless.*.ts` and `config/locales/devise-webauthn.*.ts` translate those
  gems, which have English only.
  `config/locales/accounts.*.ts` has the rest: this app's own views, the account types' names, and three
  Spanish messages that `devise-i18n` leaves empty.
- **A message keeps the language it was sent in.**
- **Titles are translated too.** `deviseTitle` in `app/helpers/titles-helper.ts` gives each Devise page the
  words of its heading and the account type, since most of those views come from a gem. Add a line there
  for a new Devise controller. Every other page sets `contentFor("title")`.
- **A missing translation falls back to English**, except in the tests, where it is an error. The
  gallery's own explanations are in English only.
- **`app/views/admins/paranoid-verification-code/show.html.tse` replaces the gem's view**, whose heading
  prints its code, `t('.submit_verification_code')`, instead of the words.

## Plugins that need a provider

These sign in through a provider, which would need an account of its own, and for most a secret. Their pages
show the setup code instead, read from `providers/`. The app never imports that code, but `pnpm typecheck`
checks it. Of the packages, the app loads only those for GitHub, GitLab and Facebook, and only when
[the everything account](#signing-in-with-any-provider) has their keys.

| Package                   | Page                    | Callback method    | What to know                                                                  |
| ------------------------- | ----------------------- | ------------------ | ----------------------------------------------------------------------------- |
| `omniauth-oauth2`         | `/oauth2-setup`         | `discord()`        | A base to write a strategy on, for a provider with no package of its own      |
| `omniauth-openid`         | `/openid-setup`         | `steam()`          | OpenID 2.0, which few providers still offer                                   |
| `omniauth-openid-connect` | `/openid-connect-setup` | `openid_connect()` | Any OpenID Connect provider. Check `info.emailVerified`                       |
| `omniauth-auth0`          | `/auth0-setup`          | `auth0()`          | Check `email_verified` in `extra.rawInfo`                                     |
| `omniauth-entra-id`       | `/entra-id-setup`       | `entra_id()`       | Set `tenantId`, and never match an account by email                           |
| `omniauth-facebook`       | `/facebook-setup`       | `facebook()`       | The email can be missing, and nothing says that it is verified                |
| `omniauth-github`         | `/github-setup`         | `github()`         | The email is the verified one only with `user` or `user:email` in the `scope` |
| `omniauth-gitlab`         | `/gitlab-setup`         | `gitlab()`         | A server's administrator decides which emails it sends                        |
| `omniauth-google-oauth2`  | `/google-oauth2-setup`  | `google_oauth2()`  | `info.email` is set only when verified, and `hd` limits the domain            |
| `omniauth-saml`           | `/saml-setup`           | `saml()`           | The provider posts its answer, without the session cookie or a token          |

In each, the callbacks controller finds the account by `auth.uid`, not by the email. Its method has the
provider's name exactly, underscores included. `test/integration/provider-callbacks.test.ts` checks that by
running each configuration in `providers/` with OmniAuth's test mode.

The SAML page shows two controllers as well, which the same test runs. `providers/saml-callbacks-controller.ts`
differs from `developer()`: it skips forgery protection, and cannot see who is signed in.
`providers/saml-sessions-controller.ts` is for single logout.

To add a page:

1. Add an entry with a `setup` name to `app/models/plugin.ts`, and the package to `package.json`.
2. Write `providers/<setup>.ts` and `app/views/provider-setups/_<setup>.html.tse`. The route, the
   controller and the tests read the entry. `setup` is the package's name without `omniauth-`, and
   `more` names any other files in `providers/` to show.
3. Add the package to `DECLARED_ONLY` in `packages/website/playground/scripts/declared-only.ts`, which
   gives the playground's editor its types and makes the smoke test open the page.

## How the plugins are set up

All of them are in `package.json`, and load together. `config/initializers/devise.ts`
holds only the settings that differ from the defaults, so it is much shorter than the one
`bin/trails generate devise:install` writes:

| Setting                              | Why the app changes it                                                                     |
| ------------------------------------ | ------------------------------------------------------------------------------------------ |
| `warden`                             | Adds the two strategies that ask for a code, as the gem's README does                      |
| `mailerSender`                       | Devise has no default sender, and its messages need one                                    |
| `mailer`                             | Devise's own mailer cannot send magic links; this one extends it, so it sends the rest too |
| `stretches`                          | Tests and the playground hash cheaply: a browser tab does it in JavaScript                 |
| `sendEmailChangedNotification`       | The old address hears of a new one, which `reconfirmable`, on by default, asks to confirm  |
| `sendPasswordChangeNotification`     | A changed password sends a message                                                         |
| `maximumAttempts`                    | Five wrong passwords lock an account; the default, 20, takes long to try                   |
| `securityQuestionForUnlock`          | An unlock message needs a security answer and a captcha; by default neither                |
| `paranoidCodeRegenerateAfterAttempt` | A code lasts for five attempts; the default, 10, takes long to try                         |
| `inviteFor`                          | An invitation's link lasts two weeks; by default it never expires                          |
| `invitationLimit`                    | Each teammate can send three invitations; by default there is no limit                     |
| `validateOnInvite`                   | An address that is not one is refused instead of mailed                                    |
| `resendInvitation`                   | Inviting an invited address again is refused, since the page has its own resend            |
| `createResourceOnInvitation`         | Saves the teammate with the invitation, so that the page can list who was invited          |
| `scopedViews`                        | Members, admins, two-factor users and passkey users have views of their own                |
| `signOutAllScopes`                   | Signing out of one account type leaves the others signed in                                |
| `responder.errorStatus`              | A form with errors answers 422, not 200                                                    |
| `responder.redirectStatus`           | A redirect after a `PUT` or `DELETE` answers 303, so that it is followed with a `GET`      |
| `passwordlessTokenizer`              | devise-passwordless warns when this is unset, and falls back to its older tokenizer        |
| `omniauth("developer")`              | Adds the strategy, outside production                                                      |

The everything account's providers are in `config/initializers/omniauth.ts`.
Two more settings are in `config/initializers/webauthn.ts`, for [passkeys](#passkeys): `allowedOrigins`
and `challengeStore`. `config/environments/test.ts` has a `":memory_store"` for the challenges, as they
would be lost in the `":null_store"` that a new app's tests have.

`devise-security:install` adds an initializer and 17 locale files. The app has neither: the two of its settings that
the app changes are in `config/initializers/devise.ts`, and the package loads its own locales. devise-passwordless ships no locale, so its strings are in
`config/locales/devise-passwordless.en.ts`, as its generator writes them, with the words of its message added.

## Mail

In development, `@blazetrails/letter-opener` opens each message in a new browser
tab instead of sending it. Try it at
[`/letter-opener`](http://localhost:3000/letter-opener).

Each message is also kept in `tmp/letter-opener`. On a machine with no browser,
such as a container, read it there: the app carries on without opening a tab.
`bin/trails tmp:letter-opener` removes the messages.

In production, set `SECRET_KEY_BASE`: the app has no credentials file, and does not boot
without it. Two-factor also needs [its own keys](#two-factor-sign-in).

## What is where

| Path                                        | What it holds                                                              |
| ------------------------------------------- | -------------------------------------------------------------------------- |
| `app/models/plugin.ts`                      | The list of plugins on the index                                           |
| `app/views/layouts/plugin.html.tse`         | The layout every plugin page shares                                        |
| `config/initializers/devise.ts`             | The Devise settings the app changes                                        |
| `app/controllers/demo/`                     | The demo buttons' actions, kept apart from the code worth copying          |
| `providers/`                                | The setup code that the provider setup pages show                          |
| `config/everything-providers.ts`            | Which providers are the everything account's, and not `User`'s             |
| `app/models/pending-login.ts`               | The login that waits in the session for a password or an email             |
| `config/devise-helpers.ts`                  | The types of the Devise helpers that the member views call                 |
| `app/helpers/demo/`                         | Finds that locked account for the page, only outside production            |
| `app/models/seeded-teammate.ts`             | The first teammate's login, which the seeds and a demo button restore      |
| `app/models/seeded-admin.ts`                | The admin's login, which the seeds and a demo button restore               |
| `app/models/seeded-everything.ts`           | The login of the account with every module                                 |
| `config/example-encryption-keys.ts`         | Public keys that encrypt `otp_secret`, in development, test and playground |
| `app/javascript/passkey-prompts.js`         | Says why the browser's passkey prompt failed                               |
| `app/helpers/titles-helper.ts`              | The titles of Devise's pages                                               |
| `app/helpers/captcha-helper.ts`             | The sum on the admin's unlock form                                         |
| `config/initializers/session-locale.ts`     | Answers each request in the language chosen for the session                |
| `config/locales/`                           | The words that no package translates                                       |
| `config/initializers/demo.ts`               | Remembers the account you just locked, for a demo button                   |
| `app/helpers/application-helper.ts`         | `linkToSource`, and `signedInAccounts` for the layouts                     |
| `public/gallery.css`                        | The styles, served as they are, with no asset build                        |
| `config/environments/development.ts`        | The `letterOpener` delivery method                                         |
| `test/test-helpers/letter-opener-helper.ts` | Reads the last message letter_opener wrote, so a test can follow links     |

Production does not draw the demo buttons' routes, so copying the app does not
copy them.

## Add a plugin's page

1. Give its controller `this.layout("plugin")`.
2. In the view, set `contentFor` for `title`, `adds`, `flow` and `files`. Add `demo`
   if the page has demo buttons; without it the layout leaves that part out. The
   rest of the view follows the flow, which is the place for a form.
3. Put the demo buttons' actions in `app/controllers/demo/`, and their routes in the
   `demo` namespace of `config/routes.ts`. Show them only outside production.
4. Add the page's `path` to its plugins in `app/models/plugin.ts`, which moves them to
   "Ready to try" on the index.
5. Test the flow over HTTP. After a step that sends mail, `lastMessage()` returns the
   subject, the text and the links. `allMessages()` returns every message, oldest first:

```ts
const { links } = await lastMessage();
await t.get(links[0]);
```

The test environment sets `LAUNCHY_DRY_RUN`, so no test opens a browser, and `BROWSER`,
because on Linux the dry run needs a command to print. It writes
its messages under `tmp/letter-opener-test`, where `parallelizeSetup` in
`test/test-helper.ts` gives each parallel worker its own directory; call `clearMessages()` before each test.
