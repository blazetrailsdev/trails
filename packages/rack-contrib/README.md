# @blazetrails/rack-contrib

A TypeScript port of [rack-contrib](https://github.com/rack/rack-contrib)
v2.5.0: contributed Rack middleware. The gem's own
[README](https://github.com/rack/rack-contrib/blob/v2.5.0/README.md) describes
each one.

## Usage

<!-- typecheck:setup
import type { RackApp } from "@blazetrails/rack";
declare const app: RackApp;
-->

```ts
import { Builder } from "@blazetrails/rack";
import { JSONBodyParser, StaticCache } from "@blazetrails/rack-contrib";

new Builder(null, {}, (b) => {
  b.use(JSONBodyParser);
  b.use(StaticCache, { urls: ["/images"], root: "public" });
  b.run(app);
});
```

In a trails app, use `app.config.middleware.use(JSONBodyParser)`. Each middleware
is also a module of its own, such as `@blazetrails/rack-contrib/contrib/jsonp`,
which loads without the others.

Option keys are camelCase (`requestThreshold`, `versionRegex`). A middleware
that Ruby configures with `instance_eval` takes a `function`, whose `this` is
the middleware, or an arrow function, which gets it as the argument:

<!-- typecheck:setup
import type { Builder } from "@blazetrails/rack";
import { HostMeta } from "@blazetrails/rack-contrib";
declare const b: Builder;
-->

```ts
b.use(HostMeta, (hostMeta: HostMeta) => {
  hostMeta.link({ uri: "/robots.txt", rel: "robots" });
});
```

`cookies[]`, `RouteExceptions[]=` and `ExpectationCascade#<<` are `get` / `set`,
`set` and `append`.

## Differences from Ruby

- The port follows the Rack 3 arm wherever the gem tests `Rack.release`.
- `ResponseCache` and `LazyConditionalGet` keep whatever object they are given, and
  await a cache whose `get` or `set` returns a promise.
- `Locale` keeps the locale of each request to itself, because one thread serves many
  requests at once.
- `GarbageCollector` asks V8 for a full collection, which stops the process while
  it runs.

### Profiler

There is no ruby-prof for Node, so `Profiler` measures with V8's own profiler,
through `node:inspector`, and prints the result with ports of ruby-prof's
printers.

- `profile=process_time`, `wall_time` and `allocations` are the modes, as in
  ruby-prof 2. Any other mode writes a message to `rack.errors`.
- The total calls of a function are exact. V8 does not count calls per caller, so a
  function with several callers has its total divided among them by the time spent
  in each, and those counts are estimates.
- Times are sampled every 0.1 ms, and a call too short to be
  sampled counts as 1 µs. `allocations` samples every byte and is slow.
- V8 does not name the class of an allocated object, so `graphHtml` shows how many
  objects a function allocated, without ruby-prof's table of classes.
- V8 measures the whole process. Requests served at the same moment appear in
  each other's profile, and only one profile runs at a time per middleware.
- Anyone who can add `?profile=` to a URL can start a profile. Do not put this
  middleware in front of the public, as with the gem.
- `printer: "callTree"` raises an `ArgumentError`, as it does with ruby-prof 2.
