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

## Setting up a trails app

```sh
trails generate flipper:setup
trails db:migrate
```

`flipper:setup` writes `config/initializers/flipper.ts`. If the app uses Active Record,
the initializer imports the ActiveRecord adapter, and the generator adds the migration
for its tables. It needs `@blazetrails/trailties` and `@blazetrails/thor`.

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

## Caching flags in memcached

The Dalli adapter keeps what it reads from another adapter in memcached. Install
`@blazetrails/dalli` with it:

```ts
import { Client } from "@blazetrails/dalli";
import { Flipper } from "@blazetrails/flipper";
import { Dalli } from "@blazetrails/flipper/adapters/dalli";

const cache = new Client("localhost:11211");
Flipper.configure((config) => {
  config.use(Dalli, cache, 300); // seconds; 0, the default, never expires
});
```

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

To answer checks from memory and fetch the flags in the background, give a poller the
Http adapter and read through the Poll adapter:

```ts
import { Flipper } from "@blazetrails/flipper";
import { Http } from "@blazetrails/flipper/adapters/http";
import { Poll } from "@blazetrails/flipper/adapters/poll";

const http = new Http({ url: "https://flags.example.com/flipper/api" });
const poller = Flipper.Poller.get("flags", { remoteAdapter: http, interval: 30 });
const flipper = Flipper.new(new Poll(poller, new Flipper.Adapters.Memory()));
```

The first check waits for the first fetch. The interval is in seconds, 10 or more.

## In a trails app

`Flipper::Engine` loads with the app: it sets `Flipper` up, adds the `Memoizer`
middleware, and gives Active Record models `flipperId()`. Change its settings in
`config/initializers/flipper.ts`:

```ts
import { Trails } from "@blazetrails/trailties";
import type {} from "@blazetrails/flipper/engine";

const { flipper } = Trails.application!.config;
flipper.preload = ["search"];
flipper.strict = "raise";
```

The settings are `envKey`, `memoize`, `preload`, `instrumenter`, `log`, `cloudPath`,
`strict`, `actorLimit` and `testHelp`. The environment variables keep their Ruby names
(`FLIPPER_MEMOIZE`, `FLIPPER_STRICT`). In the test environment every feature is reset
before each `ActiveSupport::TestCase` test; in another test framework, call
`TestHelp.flipperConfigure()` once and `await TestHelp.flipperReset()` before each test,
from `@blazetrails/flipper/test-help`.

## Flipper Cloud

[Flipper Cloud](https://www.flippercloud.io) syncs an app's features with the hosted
service. In a trails app, set `FLIPPER_CLOUD_TOKEN`. Features are then polled every 10
seconds. Set `FLIPPER_CLOUD_SYNC_SECRET` too, and Cloud also sends a webhook to
`/_flipper` (`config.flipper.cloudPath`) on each change, so polling drops to every 5
minutes. A webhook needs a valid signature no more than 5 minutes old.

Anywhere else, import it yourself:

```ts
import { Cloud } from "@blazetrails/flipper/cloud";

const flipper = Cloud.new({ token: "...", syncSecret: "..." });
await flipper.isEnabled("search");

const webhook = Cloud.app(flipper);
```

`webhook` is a Rack app to mount at the path Cloud posts to. Import
`@blazetrails/flipper/cloud` before you use a named instance that calls
`named.cloud()`. In a trails app you need that import only if an initializer uses the
instance, for example to check a flag. `Cloud.migrate` and `Cloud.push` are not ported yet.

## The command line

`flipper` loads `./config/environment` (or the file `-r` or `FLIPPER_REQUIRE` names) and
changes the app's features. It needs `@blazetrails/thor`.

```bash
pnpm exec flipper enable search
pnpm exec flipper enable search -a "User;1" -p 25
pnpm exec flipper show search
pnpm exec flipper help
```

## Memoizing a request

`Memoizer` reads each flag at most once in a request. Put `SetupEnv` before it to use
an instance other than the default one:

```ts
import { Flipper } from "@blazetrails/flipper";
import { Builder } from "@blazetrails/rack";

const app = new Builder(null, {}, (builder) => {
  builder.use(Flipper.Middleware.Memoizer, { preload: true });
  builder.run(async () => [200, {}, [String(await Flipper.isEnabled("search"))]]);
});
```

`preload` takes `true`, a list of feature names, or a function of the request that
answers either.

## Named instances

A second, isolated Flipper has its own adapter and groups:

```ts
import { Flipper } from "@blazetrails/flipper";
import type { NamedProxy } from "@blazetrails/flipper/named-proxy";

declare module "@blazetrails/flipper" {
  namespace Flipper {
    const crossApp: NamedProxy;
  }
}

Flipper.configure((config) => {
  config.named("cross_app", (crossApp) => {
    crossApp.adapter(() => new Flipper.Adapters.Memory());
  });
});

await Flipper.crossApp.enable("search");
await Flipper.named("cross_app").isEnabled("search");
```

The name is snake case, as in Ruby, and `Flipper` answers its camelCase spelling. The
`declare module` block is only for the type checker; `Flipper.named` needs none.

## Caching reads

`ActiveSupportCacheStore` keeps the wrapped adapter's reads in any
`ActiveSupport` cache store. Install `@blazetrails/activesupport` with it:

```ts
import { MemoryStore } from "@blazetrails/activesupport";
import { Flipper } from "@blazetrails/flipper";
import { ActiveRecord } from "@blazetrails/flipper/adapters/active-record";
import { ActiveSupportCacheStore } from "@blazetrails/flipper/adapters/active-support-cache-store";

const cache = new MemoryStore();
Flipper.configure((config) => {
  config.adapter(() => new ActiveSupportCacheStore(new ActiveRecord(), cache, 300));
});
```

A Ruby app and a trails app cannot read each other's cached values, so give each its
own `prefix`.

## Logs and metrics

Pass `Notifications` as the instrumenter, and import a subscriber. Both need
`@blazetrails/activesupport`:

```ts
import { Notifications } from "@blazetrails/activesupport";
import { Flipper } from "@blazetrails/flipper";
import "@blazetrails/flipper/instrumentation/log-subscriber";

const memory = new Flipper.Adapters.Memory();
const adapter = new Flipper.Adapters.Instrumented(memory, { instrumenter: Notifications });
Flipper.configure((config) => {
  config.default(() => Flipper.new(adapter, { instrumenter: Notifications }));
});
```

For statsd, give the configuration your client, any object with `timing` and
`increment`: `await Flipper.configuration.setStatsd(client)`.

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
`Memoizable`, `Wrapper`, `Strict`, `ActorLimit`, `ReadOnly`, `Instrumented`, `Failover`,
`Failsafe`, `DualWrite`, `OperationLogger`, `Sync`, `Http`, `Dalli` and `ActiveSupportCacheStore` adapters, the JSON export, the log and statsd subscribers, the `Memoizer` and `SetupEnv` middleware, the engine, `TestHelp`, the `flipper` command, `Feature`, `DSL`,
`Configuration`, named instances, `AdapterBuilder`, Cloud and the `Flipper` module are here. You can
create, enable and check flags, and store them in memory or, with the `ActiveRecord`
adapter, in a database that the `flipper:setup`,
`flipper:active-record` and `flipper:update` generators set up. The other storage adapters, the UI and the API are not
here yet.

One package holds what upstream splits into 12 gems. It requires only
`@blazetrails/ruby-compat`, `date` and `rack`. A part that needs another package,
such as the ActiveRecord adapter, has its own import path, and that package is an
optional peer you install yourself.
