# Devise gallery

One app with a page for each ported Devise plugin. A page explains what its
plugin adds and lets you go through the whole flow.

The index lists every plugin the gallery will cover and says which are still to
come. So far there are two pages: the classic account, where you can sign up, sign in
and sign out, and one on how mail opens.

## Run it

Build the workspace once from the repo root (`pnpm install && pnpm build`). Then,
from this directory:

```sh
bin/trails db:migrate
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

Only `User` is here so far. The top of every page shows who is signed in to each, and
signing out of one leaves the others signed in.

## How the plugins are set up

All of them are in `package.json`, and load together. `config/initializers/devise.ts`
holds only the settings that differ from the defaults, so it is much shorter than the one
`bin/trails generate devise:install` writes:

| Setting                    | Why the app changes it                                                                     |
| -------------------------- | ------------------------------------------------------------------------------------------ |
| `mailerSender`             | Devise has no default sender, and its messages need one                                    |
| `mailer`                   | Devise's own mailer cannot send magic links; this one extends it, so it sends the rest too |
| `stretches`                | Tests and the playground hash cheaply: a browser tab does it in JavaScript                 |
| `signOutAllScopes`         | Signing out of one account type leaves the others signed in                                |
| `responder.errorStatus`    | A form with errors answers 422, not 200                                                    |
| `responder.redirectStatus` | A redirect after a `PUT` or `DELETE` answers 303, so that it is followed with a `GET`      |
| `passwordlessTokenizer`    | devise-passwordless warns when this is unset, and falls back to its older tokenizer        |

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
   subject, the text and the links:

```ts
const { links } = await lastMessage();
await t.get(links[0]);
```

The test environment sets `LAUNCHY_DRY_RUN`, so no test opens a browser, and `BROWSER`,
because on Linux the dry run needs a command to print. It writes
its messages to `tmp/letter-opener-test`; call `clearMessages()` before each test.
