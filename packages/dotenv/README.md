# @blazetrails/dotenv

Loads environment variables from `.env` files when a trails app boots. It is the
port of the Ruby [dotenv](https://github.com/bkeepers/dotenv) gem 3.2.0, as
`dotenv-rails` packages it for Rails.

## Do you need it?

Node can read a `.env` file without a package. If plain `KEY=value` lines are
enough, run `node --env-file=.env` and install nothing. Like this package, Node keeps a
variable that is already set.

Install this package if you want any of these, which Node does not have:

- `${VAR}` and `$(cmd)` substitution
- the option to overwrite variables that are already set
- a set of files chosen by `TRAILS_ENV`

## Install

```sh
pnpm add @blazetrails/dotenv
```

That is all a trails app needs. The generated `config/application.ts` calls
`Bundler.require`, which imports every `@blazetrails/*` package in
`dependencies`, and the files load when the `Application` class is registered.
Keep the package in `dependencies`: `Bundler.require` does not read
`devDependencies`.

```sh
# .env
FOO=test
BAR=${FOO}bar
```

The values are in `ENV` (`env` from `@blazetrails/ruby-compat/process-adapter`)
and in `process.env`.

## Which files load

These files load from the app's root. The first file to set a variable wins, and
a missing file is skipped.

| Priority | development              | test              | production              | Commit it?                     |
| -------- | ------------------------ | ----------------- | ----------------------- | ------------------------------ |
| highest  | `.env.development.local` | `.env.test.local` | `.env.production.local` | No                             |
| 2nd      | `.env.local`             | not loaded        | `.env.local`            | No                             |
| 3rd      | `.env.development`       | `.env.test`       | `.env.production`       | Yes, if it has no secrets      |
| last     | `.env`                   | `.env`            | `.env`                  | Only with development settings |

`.env.local` is not loaded in test. Put local overrides for tests in
`.env.test.local`. A new trails app ignores `/.env*` in git, so to commit one of
these files, first add an exception to `.gitignore`. The generated
`.dockerignore` leaves out the same files, so a committed `.env.production` does
not reach the Docker image without an exception there too.

A variable that was set before boot beats every file, unless you turn on
`overwrite`.

## Options

Set options in `config/application.ts`, after `Bundler.require` and before the
`Application` class, because registering the class loads the files:

```ts
import { Dotenv } from "@blazetrails/dotenv";

Dotenv.Trails.files.push(".env.shared");
Dotenv.Trails.overwrite = true;
```

- `Dotenv.Trails.files` lists the files to load, highest priority first. Change it
  in place or assign a new array.
- `Dotenv.Trails.overwrite` makes the files replace variables that are already
  set. The default is `false`.

## Scripts, and loading earlier

`@blazetrails/dotenv/load` loads the files as soon as it is imported:

```ts
import "@blazetrails/dotenv/load";
```

- **In a script**, it loads the same files from the working directory, or from
  `TRAILS_ROOT` if that is set.
- **In an app**, make it the first import of `config/application.ts` if another
  dependency reads the environment while it is being imported. Otherwise that
  dependency runs before the files load. The app is not registered yet, so this
  also loads from `TRAILS_ROOT` or the working directory, not the app's root.

To load files you name yourself, call `Dotenv.load`, or `Dotenv.overwrite` to
replace variables that are already set. Both skip a missing file; `loadBang` and
`overwriteBang` raise.

## Required keys

`Dotenv.requireKeys` raises `Dotenv.MissingKeys` if a variable is not set. Call it
in an initializer to stop a badly configured app at boot:

```ts
import { Dotenv } from "@blazetrails/dotenv";

Dotenv.requireKeys("TEST1", "TEST2");
// Missing required configuration keys: ["TEST1", "TEST2"]
```

## Tests

When `TRAILS_ENV` is `test`, the app restores `ENV` after each test, so a test can
change a variable without affecting the next one. This works in Vitest and in
`ActiveSupport.TestCase`. To turn it off, set this next to the other options:

<!-- typecheck:setup
import { Dotenv } from "@blazetrails/dotenv";
-->

```ts
Dotenv.Trails.autorestore = false;
```

In a suite that does not boot the app, import it:

```ts
import "@blazetrails/dotenv/autorestore";
```

To change variables for one block only, use `Dotenv.modify`:

<!-- typecheck:setup
import { Dotenv } from "@blazetrails/dotenv";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { expect } from "vitest";
-->

```ts
await Dotenv.modify({ FOO: "during", BAR: "baz" }, () => {
  expect(ENV["FOO"]).toBe("during");
});
```

## A `.env` file is code

> [!WARNING]
> `$(cmd)` in a value runs `cmd` in a shell when the file loads, as in the gem.
> Never load a `.env` file from a source you do not trust. `Dotenv.parse` runs
> the commands too, although it does not change `ENV`.

```sh
echo=$(echo hello)
```

To keep a `$` as it is, put the value in single quotes or write `\$`.

## Differences from other tools

- **It is not npm `dotenv`.** This is a port of the Ruby gem, not a wrapper, and
  the two parse some files differently. npm `dotenv` leaves `${VAR}` and `$(cmd)`
  as written, and turns `\n` in double quotes into a line break. This package
  substitutes both, and keeps `\n` as two characters unless
  `DOTENV_LINEBREAK_MODE=legacy` is set.
- **It requires trailties**, as `dotenv-rails` requires railties. Importing it in
  a script loads `@blazetrails/trailties` too.
- **It has no `dotenv` command.** To run a command under a `.env` file, use
  `node --env-file` for a Node program, or npm
  [`dotenv-cli`](https://www.npmjs.com/package/dotenv-cli) for any other command.
