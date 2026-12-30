# trails on Netlify

A minimal trails application on [Netlify Functions](https://docs.netlify.com/build/functions/overview/) and
[Netlify Database](https://docs.netlify.com/build/data-and-storage/netlify-database/), Netlify's managed
PostgreSQL. It has one controller (`PostsController`: `index`, and `create` inside `Post.transaction`), one
`.tse` view and one Active Record model, `Post`.

## Deploy

1. Create a Netlify project from the repository. Netlify Database needs a credit-based plan.
2. Set the secret, for every deploy context: `netlify env:set SECRET_KEY_BASE "$(openssl rand -hex 64)"`.
3. Push. There is no database to create and no connection string to copy.

To deploy this directory from the trails repository, set the project's base directory to `examples/netlify` and
change `command` in `netlify.toml` to `pnpm -w build && pnpm run build && pnpm run db:migrate`, because the
example uses the workspace's own packages. A build command in Netlify's settings has no effect: `netlify.toml`
overrides it. An application of its own depends on published `@blazetrails/*` packages, and
`netlify.toml` is all it needs. It needs a release after `0.1.0-alpha0.21`: an earlier
`@blazetrails/vite-plugin-trails` builds a bundle that boots only from the directory that holds it, and an
earlier `@blazetrails/pg` cannot connect to Netlify Database.

## The database

- **It is provisioned by a dependency.** `@netlify/database` in `package.json` makes Netlify create the
  database, before the build command runs. Nothing imports the package: Active Record connects with its own
  `postgresql` adapter to `NETLIFY_DB_URL`, which Netlify sets in the build and in the function.
- **Prepared statements are off.** Every client of `netlify dev`'s database shares one session, where statement
  names collide. Netlify does not document whether the hosted URL is pooled, and `preparedStatements: false`
  is right for a transaction-mode pooler too.
- **Each deploy preview has its own database.** In a preview, `NETLIFY_DB_URL` names a branch of the
  database, copied from production when the preview is first made. A migration in a pull request runs there,
  on production-shaped data, and does not reach production. The copy can hold real users' data and a preview's
  URL is public, so protect previews if that matters.
- **There is no `test` entry** in `config/database.ts`. A test run erases its database, so give tests one of their
  own rather than `NETLIFY_DB_URL`.
- **Migrations are trails migrations.** The build command ends with `trails db:migrate`. The files stay in
  `db/migrate`: Netlify runs any SQL it finds in `netlify/database/migrations` with a system of its own.

In production the migration runs at the end of the build, shortly before Netlify publishes the deploy. The old
version serves requests against the new schema until then, and keeps doing so if the deploy is not published
(auto publishing is off, or a later step fails). Write migrations the previous version can run with: add a
column in one deploy, and drop the old one in a later deploy.

## How it is put together

| File                             |                                                                                                                  |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `netlify.toml`                   | the build command, the static directory (`public/`) and the files the function ships (`dist/**`)                 |
| `netlify/functions/trails.mjs`   | the function: every path, with a file in `public/` served first by the CDN                                       |
| `serverless/netlify.ts`          | boots the application once per instance and hands it each request; `vite build` bundles it as `dist/handler.mjs` |
| `config/database.ts`             | `url: process.env.NETLIFY_DB_URL`, without prepared statements                                                   |
| `config/environments/production` | logs to stdout, which is the function's log                                                                      |

Each of these was hit getting it to run:

- **Netlify must not trace the bundle.** Its default packager follows every import of the function, which took
  78 seconds on this bundle. `nodeBundler: "none"` turns that off, and `included_files` in
  `netlify.toml` names `dist/**`. An `includedFiles` in the function's own `config` would replace that list, and
  is relative to the function's file: `../../dist/**`.
- **`netlify.toml` variables exist only in the build.** The function sets `TRAILS_ENV` itself, before it
  imports the bundle.
- **Forwarding headers are not trusted.** `Client-IP` and `X-Forwarded-For` can disagree, which Action Dispatch
  refuses as IP spoofing, and a client can send `Forwarded`. The handler drops all three and takes the address
  from Netlify's `context.ip`.
- **`assumeSsl` and `forceSsl` are on, except under `netlify dev`**, which serves plain HTTP and sets
  `NETLIFY_DEV`. Netlify ends TLS before the function, so the application takes every request as HTTPS, and
  redirecting HTTP visitors is left to Netlify.
- **trails needs Node 26.** Netlify runs functions on the Node version of the build, `NODE_VERSION`.
- **The file system is read-only and an instance is short-lived.** Keep uploads in an object store, and do not
  run Action Cable or a job worker in the function.

## Run it locally

```bash
pnpm run build
netlify dev
```

`netlify dev` starts a local PostgreSQL with the function. Create the table in it from another terminal:

```bash
export NETLIFY_DB_URL=$(netlify database connect --json | jq -r .connection_string)
pnpm run db:migrate
```

The function runs the production environment, so `SECRET_KEY_BASE` must be set in the shell that runs
`netlify dev`. The Netlify CLI takes a pnpm workspace's root for the project, so inside the trails repository it
does not find the function; use `pnpm run check` there.

`pnpm run check` calls the built function from an empty directory: `GET /posts`, a `POST` without its CSRF token,
and one with it. `NETLIFY_DB_URL` names its PostgreSQL, already migrated.
