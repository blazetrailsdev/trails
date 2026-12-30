# @blazetrails/flipper

**Always `await` a flag check.** Every method that reads or writes a flag returns a
promise, whatever the storage adapter:

```ts
import { Flipper } from "@blazetrails/flipper";

const currentUser = new Flipper.Actor("User;1");

if (await Flipper.isEnabled("search", currentUser)) {
  // ...
}
await Flipper.enableActor("search", currentUser);
```

`enable` and `disable` take a boolean, an actor, a group (`":admins"`), a percentage or
an expression. A plain object there is an expression, so pass a plain-object actor
(`{ flipperId: "User;1" }`) to `enableActor` or `disableActor`.

A promise is truthy, so a check without `await` reads as "on". TypeScript rejects
`if (Flipper.isEnabled("search"))`, but it accepts
`if (!Flipper.isEnabled("search"))`, whose body then never runs. Turn on the
[`no-misused-promises`](https://typescript-eslint.io/rules/no-misused-promises/)
lint rule in your app to catch both.

## Storing flags in your database

Import the ActiveRecord adapter once, before the first check. The import makes it the
default store. Install `@blazetrails/activerecord` and `@blazetrails/arel` with it:

```ts
import "@blazetrails/flipper/adapters/active-record";
```

It reads and writes the `flipper_features` and `flipper_gates` tables of the Ruby gem.
With the import in `config/application.ts`, so that `trails` finds the generators, write the
migration that creates them, then run it:

```sh
trails generate flipper:active-record
trails db:migrate
```

`flipper:update` adds the migrations an older install is missing. To name the tables
`cross_app_flipper_features` and `cross_app_flipper_gates`, pass
`--table-prefix=cross_app_` to either generator. Both generators also need
`@blazetrails/trailties` and `@blazetrails/thor`.

## Reading flags over HTTP

The Http adapter reads and writes the flags of an app that serves Flipper's JSON API:

```ts
import { Flipper } from "@blazetrails/flipper";
import { Http } from "@blazetrails/flipper/adapters/http";

const flipper = Flipper.new(
  new Http({
    url: "https://flags.example.com/flipper/api",
    headers: { "x-token": "..." },
    basicAuthUsername: "admin",
    basicAuthPassword: "...",
    readTimeout: 5,
  }),
);
```

`debugOutput` takes any object with a `write` method. The `authorization` and
`flipper-cloud-token` headers are redacted before they reach it; any other header is
written as it is sent.

## Testing an adapter

An adapter you write can run the same tests as the built-in ones. They need
`vitest`, which nothing else in the package loads:

```ts
import { describe } from "vitest";
import {
  aFlipperAdapter,
  anAdapterThatStoresItsSyncVersion,
} from "@blazetrails/flipper/spec/shared-adapter-specs.js";
import { Memory } from "@blazetrails/flipper/adapters/memory.js";

class MyAdapter extends Memory {}

describe("MyAdapter", () => {
  aFlipperAdapter(() => new MyAdapter());
  anAdapterThatStoresItsSyncVersion(() => new MyAdapter());
});
```

Two examples fail for an adapter that does not define its own `import`: "can import
and export", and "imports a source with an older sync version from the same scope"
in `anAdapterThatStoresItsSyncVersion`. The default `import` needs `Synchronizer`,
which is not ported yet. `Memory` defines its own.

The function you pass runs before each test and must return an adapter with no
features in it. Call `anAdapterThatStoresItsSyncVersion` only if your adapter keeps
a sync version. `sharedAdapterTests`, in `test/shared-adapter-test.js`, is the port
of upstream's Minitest version.

## Status

The port of the [flipper](https://github.com/flippercloud/flipper) gem 1.5.1,
feature flags for Rails. The port is in progress (RFC 0407): the version, the
metadata, the error classes, the `Memory` and `Noop` instrumenters, `Typecast`,
the JSON and gzip serializers, `Registry`, `SyncVersion`, `SemVer`, `Actor`,
`Identifier`, `Groups`, the value types, the expression functions, `Expression`,
the gates, `GateValues`, `FeatureCheckContext`, `Adapter`, the `Memory`,
`Memoizable`, `Wrapper`, `Strict` and `Http` adapters, the JSON export, `Feature`, `DSL`,
`Configuration`, `AdapterBuilder` and the `Flipper` module are here. You can
create, enable and check flags, and store them in memory or, with the `ActiveRecord`
adapter, in a database that the `flipper:active-record` and `flipper:update`
generators set up. Named instances, the other storage adapters, the UI and the API
are not here yet.

One package holds what upstream splits into 12 gems. It requires only
`@blazetrails/ruby-compat`, `date` and `rack`. A part that needs another package,
such as the ActiveRecord adapter, has its own import path, and that package is an
optional peer you install yourself.
