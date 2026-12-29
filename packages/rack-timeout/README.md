# @blazetrails/rack-timeout

A TypeScript port of [rack-timeout](https://github.com/zombocom/rack-timeout)
v0.7.0: Rack middleware that aborts requests which have been running for longer
than a specified timeout. The gem's own
[docs](https://github.com/zombocom/rack-timeout/tree/v0.7.0/doc) describe the
request lifecycle, settings, observers and logging.

## Usage

In a trails app, import the trailtie. It inserts the middleware with the default
timeout of 15 seconds, except in the test environment:

```ts
import "@blazetrails/rack-timeout/timeout/trails";
```

The gem requires its railtie itself when Rails is loaded. A JavaScript module can
only load another conditionally with a top-level `await`, which `require()` cannot
load, so here the import is yours to write.

To choose the position yourself, import the package without the trailtie:

<!-- typecheck:setup
import { Trails } from "@blazetrails/trailties";
declare const app: NonNullable<typeof Trails.application>;
-->

```ts
import { Runtime } from "@blazetrails/rack";
import { Timeout } from "@blazetrails/rack-timeout";

app.config.middleware.insertBefore(Runtime, Timeout, { serviceTimeout: 15 });
```

In another Rack app:

<!-- typecheck:setup
import type { RackApp } from "@blazetrails/rack";
declare const app: RackApp;
-->

```ts
import { Builder } from "@blazetrails/rack";
import { Timeout } from "@blazetrails/rack-timeout";

new Builder(null, {}, (b) => {
  b.use(Timeout, { serviceTimeout: 15 });
  b.run(app);
});
```

| Option            | Default | Environment variable             |
| ----------------- | ------- | -------------------------------- |
| `serviceTimeout`  | `15`    | `RACK_TIMEOUT_SERVICE_TIMEOUT`   |
| `waitTimeout`     | `30`    | `RACK_TIMEOUT_WAIT_TIMEOUT`      |
| `waitOvertime`    | `60`    | `RACK_TIMEOUT_WAIT_OVERTIME`     |
| `servicePastWait` | `false` | `RACK_TIMEOUT_SERVICE_PAST_WAIT` |
| `termOnTimeout`   | `false` | `RACK_TIMEOUT_TERM_ON_TIMEOUT`   |

## When the exception is raised

Ruby can raise into a thread almost anywhere. JavaScript can only raise where
the running code awaits something that accepts an interrupt. When a request
times out, the state change, the log line and `termOnTimeout` happen on time.
The `RequestTimeoutException` is then raised at the first of these:

- at once, if the request is in a ruby-compat blocking call (`sleep`, a queue,
  mutex or condition variable wait);
- at the request's next Active Record query;
- when the app returns. Its response is discarded and `RequestTimeoutError` is
  raised in its place.

So a request waiting on a `fetch`, a raw socket or one slow query is not cut
short: give those calls their own timeouts, as the gem's
[risks document](https://github.com/zombocom/rack-timeout/blob/v0.7.0/doc/risks.md)
also advises. A handler that blocks the event loop stops the timer too.

The exception is raised in the ruby-compat `Thread` that runs the request, so
each concurrent request needs its own. The trails servers already work that way;
code that calls the middleware itself should wrap each call in `new Thread(...)`.
