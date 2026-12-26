# Devise gallery

One app with a page for each ported Devise plugin. A page explains what its
plugin adds and lets you go through the whole flow.

The index lists every plugin the gallery will cover and says which are still to
come. So far there are three pages: the classic account, with nine of Devise's modules,
invitations, and one on how mail opens.

It also runs in the [playground](https://blazetrails.dev/playground/#app=devise), with nothing to
install.

## Run it

Build the workspace once from the repo root (`pnpm install && pnpm build`). Then,
from this directory:

```sh
bin/trails db:prepare   # creates the database, and seeds the first teammate
bin/trails server   # or `pnpm dev`; serves on :3000
pnpm test           # vitest: HTTP integration tests
pnpm build          # bin/trails build: compile the views and type-check the app
```

## Why there are four account types

One model cannot hold every module, so each page gets its own model and its own sign-in:

| Model      | Page            | Why it is separate                                                                     |
| ---------- | --------------- | -------------------------------------------------------------------------------------- |
| `User`     | Classic account | Devise allows `omniauthable` on one model only, and this is the one                    |
| `Member`   | Magic link      | Signs in with an emailed link, through a sessions controller that asks for no password |
| `Teammate` | Invitations     | Has no sign-up: an account starts with an invitation                                   |
| `Admin`    | Strict account  | `secureValidatable`, from devise-security, takes the place of Devise's `validatable`   |

`User` and `Teammate` are here so far. The top of every page shows who is signed in to each, and
signing out of one leaves the others signed in.

## The classic account

`User` lists every Devise module except `omniauthable`, which comes later. You can sign up,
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

## How the plugins are set up

All of them are in `package.json`, and load together. `config/initializers/devise.ts`
holds only the settings that differ from the defaults, so it is much shorter than the one
`bin/trails generate devise:install` writes:

| Setting                          | Why the app changes it                                                                     |
| -------------------------------- | ------------------------------------------------------------------------------------------ |
| `mailerSender`                   | Devise has no default sender, and its messages need one                                    |
| `mailer`                         | Devise's own mailer cannot send magic links; this one extends it, so it sends the rest too |
| `stretches`                      | Tests and the playground hash cheaply: a browser tab does it in JavaScript                 |
| `sendEmailChangedNotification`   | The old address hears of a new one, which `reconfirmable`, on by default, asks to confirm  |
| `sendPasswordChangeNotification` | A changed password sends a message                                                         |
| `maximumAttempts`                | Five wrong passwords lock an account; the default, 20, takes long to try                   |
| `inviteFor`                      | An invitation's link lasts two weeks; by default it never expires                          |
| `invitationLimit`                | Each teammate can send three invitations; by default there is no limit                     |
| `validateOnInvite`               | An address that is not one is refused instead of mailed                                    |
| `resendInvitation`               | Inviting an invited address again is refused, since the page has its own resend            |
| `createResourceOnInvitation`     | Saves the teammate with the invitation, so that the page can list who was invited          |
| `signOutAllScopes`               | Signing out of one account type leaves the others signed in                                |
| `responder.errorStatus`          | A form with errors answers 422, not 200                                                    |
| `responder.redirectStatus`       | A redirect after a `PUT` or `DELETE` answers 303, so that it is followed with a `GET`      |
| `passwordlessTokenizer`          | devise-passwordless warns when this is unset, and falls back to its older tokenizer        |

`devise-security:install` adds an initializer and 17 locale files. The app has neither: it changes none of those settings yet, and the
package loads its own locales. devise-passwordless ships no locale, so its strings are in
`config/locales/devise-passwordless.en.ts`, as its generator writes them.

devise-security sends an account with an expired password, or with a code to enter, to a
page of its own, from every page of an app. `ApplicationController` turns that off, so
that the strict account cannot lock the rest of the gallery.

## Mail

In development, `@blazetrails/letter-opener` opens each message in a new browser
tab instead of sending it. Try it at
[`/letter-opener`](http://localhost:3000/letter-opener).

Each message is also kept in `tmp/letter-opener`. On a machine with no browser,
such as a container, read it there: the app carries on without opening a tab.
`bin/trails tmp:letter-opener` removes the messages.

In production, set `SECRET_KEY_BASE`: the app has no credentials file, and does not boot
without it.

## What is where

| Path                                        | What it holds                                                          |
| ------------------------------------------- | ---------------------------------------------------------------------- |
| `app/models/plugin.ts`                      | The list of plugins on the index                                       |
| `app/views/layouts/plugin.html.tse`         | The layout every plugin page shares                                    |
| `config/initializers/devise.ts`             | The Devise settings the app changes                                    |
| `app/controllers/demo/`                     | The demo buttons' actions, kept apart from the code worth copying      |
| `app/models/seeded-teammate.ts`             | The first teammate's login, which the seeds and a demo button restore  |
| `config/initializers/demo.ts`               | Remembers the account you just locked, for a demo button               |
| `app/helpers/application-helper.ts`         | `linkToSource`, and `signedInAccounts` for the top of every page       |
| `public/gallery.css`                        | The styles, served as they are, with no asset build                    |
| `config/environments/development.ts`        | The `letterOpener` delivery method                                     |
| `test/test-helpers/letter-opener-helper.ts` | Reads the last message letter_opener wrote, so a test can follow links |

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
its messages to `tmp/letter-opener-test`; call `clearMessages()` before each test.
