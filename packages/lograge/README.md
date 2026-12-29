# @blazetrails/lograge

Replaces Trails' several log lines per request with one line. It is the port of
the Ruby [lograge](https://github.com/roidrage/lograge) gem 0.16.0.

```text
method=GET path=/users format=html controller=UsersController action=index status=200 allocations=0 duration=58.33 view=40.43
```

## Install

```sh
pnpm add @blazetrails/lograge
```

Then turn it on in an environment file:

<!-- typecheck:setup
import { Trails } from "@blazetrails/trailties";
declare const config: NonNullable<typeof Trails.application>["config"];
import "@blazetrails/lograge";
-->

```ts
// config/environments/production.ts
config.lograge.enabled = true;
```

If the app uses Action Cable, its connection and channel events are logged the
same way.

## Options

Every option is set on `config.lograge`.

| Option                  | What it does                                                                                              |
| ----------------------- | --------------------------------------------------------------------------------------------------------- |
| `formatter`             | The object whose `call(data)` returns the line. The default is `new Lograge.Formatters.KeyValue()`        |
| `customOptions`         | An object, or a function of the event, whose keys are added to the line                                   |
| `customPayload(block)`  | Adds what the block returns for the controller to `event.payload.customPayload`. The block can be `async` |
| `beforeFormat`          | A function of the data and the payload that can change the data before it is formatted                    |
| `ignoreActions`         | An action or an array of actions to leave out, such as `"UsersController#index"`                          |
| `ignoreCustom`          | A function of the event that returns `true` to leave it out                                               |
| `baseControllerClass`   | The name or names of the classes `customPayload` applies to. The default is `"ActionController::Base"`    |
| `logger`                | A logger for these lines, in place of the app's logger                                                    |
| `logLevel`              | The level the lines are logged at. The default is `"info"`                                                |
| `keepOriginalTrailsLog` | `true` keeps Trails' own request log. Give `logger` its own file when you set it                          |

If a controller overrides `appendInfoToPayload` and the `customPayload` block is
`async`, the override must return what `super` returns, so that the request waits
for it. An override that drops it logs the line without the custom payload. A
block that is not `async` needs nothing.

The formatters are `Cee`, `Graylog2`, `Json`, `KeyValue`, `KeyValueDeep`,
`L2met`, `Lines`, `Logstash`, `LTSV` and `Raw`. All of them work without
installing another package.
