# Twitter clone — a trails app with Devise accounts

A minimal Twitter/X clone laid out as `trails new twitter-clone --minimal`
generates it: `bin/trails`, `config/`, and `app/models` + `app/controllers`
loaded by Zeitwerk, run on Node's native type stripping (no `tsx`, no build
step before boot).

It exercises the parts of trails you reach for first:

- **Accounts with Devise** — every Devise module but `omniauthable`, set up
  with the gem's own generators (see [Accounts](#accounts-devise) below).
- **Migrations** — timestamped files in `db/migrate/`, run by
  `bin/trails db:migrate` / `db:setup`. The four app migrations are
  `Migration.get(8.0)` subclasses with a reversible `change()`. Devise's
  `add_devise_to_users` is a `Migration.get(8.1)` with `up` and a `down` that
  raises `IrreversibleMigration`, as the generator writes it, so
  `db:rollback` stops there.
- **Models** — `class X extends ApplicationRecord` with `belongsTo`,
  `hasMany`, `hasMany … through:` (self-referential follows), scopes and
  validations (`app/models/`).
- **Controllers and routes** — `ActionController::Base` controllers
  (`app/controllers/`) behind nested `resources` (`config/routes.ts`),
  serving HTML pages and a JSON API.
- **Error mapping** — `rescueFrom` in `ApplicationController`:
  `RecordNotFound` → 404, `RecordInvalid` → 422, `RecordNotUnique` → 409,
  acting through another user's URL → 403, malformed JSON → 400.

## Run it

Build the workspace once from the repo root (`pnpm build`). Then, from this
directory:

```sh
bin/trails db:setup     # create the database, load the schema, seed it (ada, grace, alan; password "password")
bin/trails server       # or `pnpm dev`; serves on :3000
pnpm test               # vitest: model smoke + HTTP integration tests
pnpm build              # bin/trails build --no-check: autoload manifests + compiled views
```

Connection settings live in `config/database.ts`, keyed by environment;
`TRAILS_ENV` (default `development`) picks the entry. Each environment is a
SQLite file under `storage/`.

### Deploy

```sh
pnpm install --frozen-lockfile
bin/trails build --no-check  # write the autoload manifests and compile the views
TRAILS_ENV=production bin/trails db:prepare
TRAILS_ENV=production bin/trails server
```

The app serves no JavaScript or stylesheets, so there is no `assets:precompile`
step. Set `config.actionMailer.defaultUrlOptions` and `smtpSettings` in
`config/environments/production.ts` before Devise sends real mail.

## Database tasks

| Command                        | Description                                  |
| ------------------------------ | -------------------------------------------- |
| `bin/trails db:create`         | Create the database                          |
| `bin/trails db:drop`           | Delete the database                          |
| `bin/trails db:migrate`        | Run pending migrations, dump `db/schema.ts`  |
| `bin/trails db:rollback`       | Roll back the last migration (`STEP=n`)      |
| `bin/trails db:migrate:status` | Show each migration's `up`/`down` state      |
| `bin/trails db:seed`           | Load `db/seeds.ts`                           |
| `bin/trails db:setup`          | `create` + `schema:load` + `seed`            |
| `bin/trails db:prepare`        | Create if needed, migrate, seed when created |
| `bin/trails db:reset`          | `drop` + `setup`                             |

## Accounts (Devise)

Set up exactly as a Rails app adds Devise:

```sh
bin/trails generate devise:install   # config/initializers/devise.ts, config/locales/devise.en.ts
bin/trails generate devise User      # db/migrate/…_add_devise_to_users.ts, deviseFor("users")
bin/trails generate devise:views     # app/views/devise/**, edited below
```

`User` turns on nine modules (`app/models/user.ts`), configured in
`config/initializers/devise.ts`:

| Module                    | What to try                                                                                                                                                                                                            |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `databaseAuthenticatable` | Log in at `/users/sign-in` with your **handle or email** (`authenticationKeys = ["login"]`, `User.findForDatabaseAuthentication`). Handles may hold only letters, digits and `_`, so a handle never reads as an email. |
| `registerable`            | Sign up at `/users/sign-up` (email, handle, display name); edit your account or cancel it at `/users/edit`.                                                                                                            |
| `validatable`             | Email format and a 6–128 character password are checked on sign-up.                                                                                                                                                    |
| `confirmable`             | Sign-up mails a confirmation link; you cannot log in until you follow it. Changing your email mails the new address and keeps the old one until confirmed.                                                             |
| `recoverable`             | "Forgot your password?" mails a reset link, valid for 6 hours. A "Password Changed" notice follows the reset.                                                                                                          |
| `lockable`                | Five wrong passwords lock the account (the fourth warns you). It unlocks by the mailed link or by itself after an hour.                                                                                                |
| `rememberable`            | "Remember me" keeps you signed in for two weeks, past the session timeout.                                                                                                                                             |
| `timeoutable`             | An idle session expires after 30 minutes.                                                                                                                                                                              |
| `trackable`               | The home page shows your sign-in count and last sign-in IP.                                                                                                                                                            |

In development, mail is written to `tmp/mails` (the `file` delivery method)
and listed with its links at [`/mailbox`](http://localhost:3000/mailbox), so
every confirmation, unlock and reset link can be followed without a mail
server. In tests, mail goes to `ActionMailer::Base.deliveries`.

`test/integration/accounts.test.ts` walks each of these flows over HTTP.

The generated views do not yet type-check (story
`devise-view-helpers-untyped-in-app-views`), so `pnpm build` runs
`trails build --no-check`, and **nothing in this app is type-checked** (models,
controllers, config and tests included) until that story lands.

## API

Reads are public. Writes need a signed-in user (the session cookie from
`/users/sign-in`). Without one, a JSON request (a JSON `Accept` or
`Content-Type`) answers 401, and any other request is redirected to the
sign-in page, as Devise's failure app does for navigational formats. The
`:handle` in a write's URL must be your own, or the request answers 403.

| Method & path                        | Description                         |
| ------------------------------------ | ----------------------------------- |
| `GET  /users/:handle`                | Profile + follower/following counts |
| `POST /users/:handle/tweets`         | Post a tweet (`body`)               |
| `GET  /users/:handle/tweets`         | A user's tweets, newest first       |
| `GET  /users/:handle/timeline`       | Tweets from everyone they follow    |
| `POST /users/:handle/follow/:target` | Follow another user                 |
| `POST /tweets/:id/like`              | Like a tweet as yourself            |
| `GET  /up`                           | Health check                        |

Accounts are created through Devise's sign-up, not the API.

### Example session

The API shares the browser's session, so sign in through the HTML form
first. In development every write needs a CSRF token, and Devise issues a new
one at sign-in, so read it again from the page afterwards:

```sh
token() { curl -s -c jar -b jar "localhost:3000$1" | grep -o 'name="csrf-token" content="[^"]*"' | cut -d'"' -f4; }
curl -s -c jar -b jar -o /dev/null localhost:3000/users/sign-in \
  --data-urlencode "authenticity_token=$(token /users/sign-in)" \
  --data-urlencode "user[login]=alan" --data-urlencode "user[password]=password"
csrf=$(token /)
curl -s -b jar -X POST localhost:3000/users/alan/follow/ada -H "x-csrf-token: $csrf"
curl -s -b jar -X POST localhost:3000/users/alan/tweets -H "x-csrf-token: $csrf" \
  -H 'content-type: application/json' -d '{"body":"hello from alan"}'
curl -s localhost:3000/users/alan/timeline
```

## Zero-declare, schema-driven models via `bin/trails build`

The models are Rails-style static blocks with no `declare` fields for their
columns. Their attributes come from the schema:

- **Types:** [`bin/trails build`](../../README.md#typed-models-with-bintrails-build)
  reads `db/schema.ts` and injects a `declare` member per column, plus
  association proxies and scope readers, when it type-checks. The `build`
  script passes `--no-check` until Devise's generated views type-check
  (story `devise-view-helpers-untyped-in-app-views`), so for now those types
  are not checked. `bin/trails db:migrate` rewrites `db/schema.ts`; commit it,
  as Rails apps commit `schema.rb`.
- **Runtime:** the columns are reflected from the live database, as Rails
  does.

Plain `tsc` cannot type these files; `bin/trails build` will, once that story
lands. The runtime is unaffected either way.
