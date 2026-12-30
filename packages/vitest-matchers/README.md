# @blazetrails/vitest-matchers

Matchers for [Vitest](https://vitest.dev) that compare as Ruby does, and ports of the matchers of
two RSpec gems.

## Install

```sh
pnpm add -D @blazetrails/vitest-matchers vitest
```

## Matchers for Ruby semantics

List `@blazetrails/vitest-matchers/setup` in `setupFiles` in your Vitest config, or import it in a
test:

<!-- typecheck:setup
import { expect } from "vitest";
-->

```ts
import "@blazetrails/vitest-matchers/setup";

expect(0).toBeRubyTruthy();
expect(undefined).toBeNil();
expect([3, 1, 2]).toContainExactly(1, 2, 3);
```

Use one only where Vitest's own matcher gives the wrong answer, such as `toBeTruthy` on a value that
can be `0` or `""`.

`toBeEmpty` asks the receiver's own `isEmpty`. On a relation or an association that is a query, so
await the assertion: `await expect(user.posts).toBeEmpty()`.

## State machines

`@blazetrails/vitest-matchers/state-machines-rspec` ports the matchers of the
[state_machines-rspec](https://github.com/state-machines/state_machines-rspec) gem, for
[`@blazetrails/state-machines`](../state-machines/README.md). Importing it adds them to `expect`:

<!-- typecheck:setup
import { expect } from "vitest";
import type { StateMachineMethods } from "@blazetrails/state-machines";
declare const vehicle: StateMachineMethods<{ state: "parked" | "idling"; event: "ignite" }>;
-->

```ts
import "@blazetrails/vitest-matchers/state-machines-rspec";

expect(vehicle).toHaveState("parked");
expect(vehicle).toRejectState("flying");
await expect(vehicle).toHandleEvent("ignite", { when: "parked" });
await expect(vehicle).toRejectEvent("park", { when: "parked" });
await expect(vehicle).toTransitionFrom("parked", { toState: "idling", onEvent: "ignite" });
```

**Await the matchers that fire or question an event**: `toHandleEvents`, `toRejectEvents` and
`toTransitionFrom`, with their singular and plural spellings. An assertion that is not awaited cannot
fail its test. `toHaveStates` and `toRejectStates` are synchronous.

| Ruby                                                           | trails                                                                       |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `is_expected.to have_states :parked, :idling`                  | `expect(vehicle).toHaveStates("parked", "idling")`                           |
| `is_expected.to handle_events :ignite, when: :parked`          | `await expect(vehicle).toHandleEvents("ignite", { when: "parked" })`         |
| `is_expected.to transition_from :parked, to_state: :idling, …` | `await expect(vehicle).toTransitionFrom("parked", { toState: "idling", … })` |

## Locale files

`@blazetrails/vitest-matchers/i18n-spec` ports the `i18n-spec` gem. `aValidLocaleFile(path)` defines
its shared examples, and the matchers, such as `toBeParseable`, are async.
